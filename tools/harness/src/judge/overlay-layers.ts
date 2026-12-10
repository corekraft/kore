import { compareOutsideValues } from "./overlay-features.js";

export interface AddedLayer {
  readonly component: string;
  readonly path: string;
}

export interface GatedLayer extends AddedLayer {
  readonly flag: string | undefined;
  readonly filtered: boolean;
}

export interface CatalogComponent {
  readonly name: string;
  readonly valuesFlags?: Readonly<Record<string, string>>;
  readonly layersFilteredByValuesFlags?: true;
}

export type Reading<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: string };

type Layers = Map<string, string[]>;

const CATALOG = "infra/catalog/components.yaml";

const UNREADABLE =
  "The environment overlay cannot be read at both commits, so its componentValues layers cannot be read. Make the overlay readable at the base and head commits, then rerun.";

const OUTSIDE =
  "The overlay edit changes a value outside componentValues, so its layers cannot be read apart from that change. Make the edit only add componentValues layers, then rerun.";

const MALFORMED =
  "componentValues must map each component name to a list of layer paths, so its layers cannot be read. Fix the componentValues block of the overlay, then rerun.";

const isLayerList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((path) => typeof path === "string");

function refuse(reason: string): Reading<never> {
  return { ok: false, reason };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
}

function layersOf(text: string): Layers | undefined {
  const parsed = parseJson(text);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return undefined;
  }
  const block: unknown = (parsed as { componentValues?: unknown })
    .componentValues;
  if (block === undefined) {
    return new Map();
  }
  if (typeof block !== "object" || block === null || Array.isArray(block)) {
    return undefined;
  }
  const entries = Object.entries(block);
  return entries.every(([, value]) => isLayerList(value))
    ? new Map(entries as [string, string[]][])
    : undefined;
}

function addedInOrder(
  earlier: readonly string[],
  later: readonly string[],
): string[] | undefined {
  const added: string[] = [];
  let next = 0;
  for (const path of later) {
    if (path === earlier[next]) {
      next += 1;
    } else {
      added.push(path);
    }
  }
  return next === earlier.length ? added : undefined;
}

export function addedLayers(
  before: string | undefined,
  after: string | undefined,
): Reading<AddedLayer[]> {
  const outside = compareOutsideValues(before, after);
  if (outside === "unreadable" || before === undefined || after === undefined) {
    return refuse(UNREADABLE);
  }
  if (outside === "different") {
    return refuse(OUTSIDE);
  }
  const base = layersOf(before);
  const head = layersOf(after);
  if (base === undefined || head === undefined) {
    return refuse(MALFORMED);
  }
  const layers: AddedLayer[] = [];
  for (const component of new Set([...head.keys(), ...base.keys()])) {
    const added = addedInOrder(
      base.get(component) ?? [],
      head.get(component) ?? [],
    );
    if (added === undefined) {
      return refuse(
        `The edit removes or moves a componentValues layer of ${component}. Only additions can be read; keep each existing layer of ${component} in its place, then rerun.`,
      );
    }
    layers.push(...added.map((path) => ({ component, path })));
  }
  return { ok: true, value: layers };
}

function componentOf(value: unknown): CatalogComponent | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { name, valuesFlags, layersFilteredByValuesFlags } = value as {
    name?: unknown;
    valuesFlags?: unknown;
    layersFilteredByValuesFlags?: unknown;
  };
  if (typeof name !== "string") {
    return undefined;
  }
  return {
    name,
    ...(typeof valuesFlags === "object" && valuesFlags !== null
      ? { valuesFlags: valuesFlags as Record<string, string> }
      : {}),
    ...(layersFilteredByValuesFlags === true
      ? { layersFilteredByValuesFlags: true as const }
      : {}),
  };
}

export function catalogComponents(
  text: string | undefined,
): Reading<CatalogComponent[]> {
  if (text === undefined) {
    return refuse(
      `The component catalog cannot be read at the base commit, so no layer's flag can be found. Make ${CATALOG} readable at the base commit, then rerun.`,
    );
  }
  const parsed = parseJson(text);
  if (parsed === undefined) {
    return refuse(
      `${CATALOG} is not JSON, so its valuesFlags cannot be read. Keep the catalog as JSON-compatible YAML, then rerun.`,
    );
  }
  const list =
    typeof parsed === "object" && parsed !== null
      ? (parsed as { components?: unknown }).components
      : undefined;
  if (!Array.isArray(list)) {
    return refuse(
      `${CATALOG} has no components list, so its valuesFlags cannot be read. Restore the components list, then rerun.`,
    );
  }
  return {
    ok: true,
    value: list.flatMap((entry) => componentOf(entry) ?? []),
  };
}

export function gatedLayers(
  layers: readonly AddedLayer[],
  components: readonly CatalogComponent[],
): GatedLayer[] {
  return layers.map((layer) => {
    const component = components.find((c) => c.name === layer.component);
    const flags = component?.valuesFlags;
    const flag =
      flags !== undefined && Object.hasOwn(flags, layer.path)
        ? flags[layer.path]
        : undefined;
    return {
      ...layer,
      flag,
      filtered: component?.layersFilteredByValuesFlags === true,
    };
  });
}
