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

type Importers =
  | { readonly ok: true; readonly map: Map<string, string[]> }
  | { readonly ok: false; readonly reason: string };

function importersOf(
  sources: readonly string[],
  reader: ComponentReader,
): Importers {
  const map = new Map<string, string[]>(sources.map((s) => [s, []]));
  for (const source of sources) {
    const specs = reader.importsOf(source);
    if (specs === undefined) {
      return {
        ok: false,
        reason: `The imports of ${source} cannot be read at the head commit, so the reach check refuses every file. Make ${source} readable, then rerun.`,
      };
    }
    for (const spec of specs.filter((s) => RELATIVE.test(s))) {
      const target = posix.join(
        posix.dirname(source),
        spec.replace(/\.js$/, ".ts"),
      );
      const list = map.get(target);
      if (list === undefined) {
        return {
          ok: false,
          reason: `${source} imports ${spec}, which resolves to ${target}, outside the source list, so the reach check cannot follow it. Import only non-test sources, or remove the import, then rerun.`,
        };
      }
      list.push(source);
    }
  }
  return { ok: true, map };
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
  if (owner === undefined) {
    return undefined;
  }
  const sharing = components.filter((c) => c.entry === owner.entry);
  return sharing.every((c) => off.has(c.flag))
    ? { file: path, component: owner.name, flag: owner.flag }
    : undefined;
}

export interface ComponentCheck {
  readonly gates: ComponentGate[];
  readonly unreadable?: string;
}

const refused = (unreadable: string): ComponentCheck => ({
  gates: [],
  unreadable,
});

export function componentGates(
  paths: readonly string[],
  off: ReadonlySet<string>,
  reader: ComponentReader,
): ComponentCheck {
  if (paths.length === 0) {
    return { gates: [] };
  }
  const components = reader.components();
  if (components === undefined) {
    return refused(
      "The component catalog cannot be read at the base commit, so the reach check refuses every file. Make the catalog readable, then rerun.",
    );
  }
  const sources = reader.sources();
  if (sources === undefined) {
    return refused(
      "The source list cannot be read at the head commit, so the reach check refuses every file. Make the source tree readable, then rerun.",
    );
  }
  const read = importersOf(sources, reader);
  if (!read.ok) {
    return refused(read.reason);
  }
  const missing = paths.find((path) => !read.map.has(path));
  if (missing !== undefined) {
    return refused(
      `${missing} is changed but is not in the source list at the head commit, so the reach check cannot find its importers. Check that it is a non-test source, then rerun.`,
    );
  }
  const gates = paths.flatMap((path) => {
    const gate = gateOf(path, components, off, read.map);
    return gate === undefined ? [] : [gate];
  });
  return { gates: gates.length === paths.length ? gates : [] };
}
