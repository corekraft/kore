export const CATALOG_PATH = "infra/catalog/components.yaml";

export const ALLOWED = {
  component: "kore-observability-config",
  chart: "infra/observability/config",
  layer: "infra/observability/alerts/values.yaml",
} as const;

type Json = Record<string, unknown>;

function isJson(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function object(value: unknown): Json | undefined {
  return isJson(value) ? value : undefined;
}

function parsed(text: string): Json | undefined {
  try {
    return object(JSON.parse(text));
  } catch {
    return undefined;
  }
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => {
    const map = object(item);
    return map === undefined
      ? item
      : Object.fromEntries(
          Object.entries(map).sort(([a], [b]) => a.localeCompare(b)),
        );
  });
}

function componentsOf(catalog: Json | undefined): Json[] | undefined {
  const list = catalog?.components;
  if (!Array.isArray(list)) {
    return undefined;
  }
  const items = list.map(object);
  return items.every(isJson) ? items : undefined;
}

function namingChart(components: Json[]): Json[] {
  return components.filter((component) => component.chart === ALLOWED.chart);
}

function plainBase(component: Json | undefined): boolean {
  return (
    component?.name === ALLOWED.component &&
    component.kind === "local-chart" &&
    ["values", "valuesFlags", "patches", "owner"].every(
      (key) => !Object.hasOwn(component, key),
    )
  );
}

export function catalogGainsLayer(baseText: string, headText: string): boolean {
  const base = componentsOf(parsed(baseText));
  const head = componentsOf(parsed(headText));
  if (base === undefined || head === undefined) {
    return false;
  }
  const [owner] = namingChart(base);
  if (namingChart(base).length !== 1 || namingChart(head).length !== 1) {
    return false;
  }
  const expected = base.map((component) =>
    component === owner ? { ...component, values: [ALLOWED.layer] } : component,
  );
  return plainBase(owner) && canonical(head) === canonical(expected);
}

export function overlayLeavesAlone(text: string): boolean {
  const overlay = parsed(text);
  if (overlay === undefined || text.includes(ALLOWED.layer)) {
    return false;
  }
  if (overlay.componentValues === undefined) {
    return true;
  }
  const values = object(overlay.componentValues);
  return values !== undefined && !Object.hasOwn(values, ALLOWED.component);
}
