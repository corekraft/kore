import { posix } from "node:path";

export const COMPONENT_RULE = "judge-component-gate";

export interface Component {
  readonly name: string;
  readonly flag: string;
  readonly entry: string;
}

export interface ComponentGate {
  readonly file: string;
  readonly component: string;
  readonly flag: string;
}

export interface ComponentReader {
  components(): readonly Component[] | undefined;
  sources(): readonly string[] | undefined;
  importsOf(path: string): readonly string[] | undefined;
}

export const NO_COMPONENTS: ComponentReader = {
  components: () => undefined,
  sources: () => undefined,
  importsOf: () => undefined,
};

const MAPPING =
  /^(infra\/(catalog|charts|environments)\/|images\/|\.github\/workflows\/|tools\/kore\/package\.json$)/;
const RELATIVE = /^\.\.?\//;

export const editsMapping = (paths: readonly string[]): boolean =>
  paths.some((path) => MAPPING.test(path));

function importersOf(
  sources: readonly string[],
  reader: ComponentReader,
): Map<string, string[]> | undefined {
  const importers = new Map<string, string[]>(sources.map((s) => [s, []]));
  for (const source of sources) {
    const specs = reader.importsOf(source);
    if (specs === undefined) {
      return undefined;
    }
    for (const spec of specs.filter((s) => RELATIVE.test(s))) {
      const target = posix.join(
        posix.dirname(source),
        spec.replace(/\.js$/, ".ts"),
      );
      const list = importers.get(target);
      if (list === undefined) {
        return undefined;
      }
      list.push(source);
    }
  }
  return importers;
}

function reachedOnly(
  path: string,
  entry: string,
  importers: ReadonlyMap<string, readonly string[]>,
): boolean {
  const memo = new Map<string, boolean>();
  const holds = (node: string): boolean => {
    const known = memo.get(node);
    if (known !== undefined) {
      return known;
    }
    memo.set(node, false);
    const up = importers.get(node);
    const ok =
      up !== undefined &&
      (node === entry ? up.length === 0 : up.length > 0 && up.every(holds));
    memo.set(node, ok);
    return ok;
  };
  return holds(path);
}

function gateOf(
  path: string,
  components: readonly Component[],
  off: ReadonlySet<string>,
  importers: ReadonlyMap<string, readonly string[]>,
): ComponentGate | undefined {
  const owner = components.find(
    (c) => off.has(c.flag) && reachedOnly(path, c.entry, importers),
  );
  return owner === undefined
    ? undefined
    : { file: path, component: owner.name, flag: owner.flag };
}

export function componentGates(
  paths: readonly string[],
  off: ReadonlySet<string>,
  reader: ComponentReader,
): ComponentGate[] {
  const components = reader.components();
  const sources = reader.sources();
  if (paths.length === 0 || components === undefined || sources === undefined) {
    return [];
  }
  const importers = importersOf(sources, reader);
  if (importers === undefined) {
    return [];
  }
  const gates = paths.flatMap((path) => {
    const gate = gateOf(path, components, off, importers);
    return gate === undefined ? [] : [gate];
  });
  return gates.length === paths.length ? gates : [];
}
