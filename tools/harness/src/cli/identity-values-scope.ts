import { posix } from "node:path";

export const CATALOG_PATH = "infra/catalog/components.yaml";

export class UnnormalizedPathError extends Error {
  readonly unnormalized = true;
}

export interface CatalogComponent {
  readonly name: string;
  readonly namespace?: string;
  readonly kind?: string;
  readonly chart?: string;
  readonly values?: readonly string[];
  readonly valuesFlags?: Readonly<Record<string, string>>;
  readonly [key: string]: unknown;
}

export interface Catalog {
  readonly components: readonly CatalogComponent[];
}

export interface ValuesScope {
  readonly component: string;
  readonly root: string;
  readonly catalogMoved: boolean;
  readonly layers: readonly string[];
}

export function isNormalized(path: string): boolean {
  return posix.normalize(path) === path && !path.endsWith("/");
}

function requireNormalized(path: string, role: string): string {
  if (isNormalized(path)) {
    return path;
  }
  const normalized = posix.normalize(path).replace(/\/+$/u, "");
  throw new UnnormalizedPathError(
    `cannot prove a values move: the ${role} "${path}" is not in normalized form; write it as "${normalized}"`,
  );
}

function requireComponentNormalized(component: CatalogComponent): void {
  if (typeof component.chart === "string") {
    requireNormalized(component.chart, `chart of ${component.name}`);
  }
  for (const layer of component.values ?? []) {
    requireNormalized(layer, `values path of ${component.name}`);
  }
  for (const key of Object.keys(component.valuesFlags ?? {})) {
    requireNormalized(key, `valuesFlags key of ${component.name}`);
  }
}

function requireCatalogNormalized(catalog: Catalog): void {
  for (const component of catalog.components) {
    requireComponentNormalized(component);
  }
}

function requireOverlayNormalized(overlay: Overlay): void {
  for (const [name, layers] of Object.entries(overlay.componentValues ?? {})) {
    for (const layer of layers) {
      requireNormalized(layer, `overlay values path of ${name}`);
    }
  }
}

function layerPaths(component: CatalogComponent | undefined): string[] {
  return [...(component?.values ?? [])];
}

function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => a.localeCompare(b)),
        )
      : item,
  );
}

function byName(catalog: Catalog, name: string): CatalogComponent | undefined {
  return catalog.components.find((component) => component.name === name);
}

function valuesOf(component: CatalogComponent | undefined): string {
  return canonical(layerPaths(component));
}

function ownedByArgoCd(component: CatalogComponent): boolean {
  return component.owner === "argocd";
}

function withoutValues(component: CatalogComponent): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(component).filter(([key]) => key !== "values"),
  );
}

function strippedOf(catalog: Catalog, name: string): unknown {
  return {
    ...catalog,
    components: catalog.components.map((component) =>
      component.name === name ? withoutValues(component) : component,
    ),
  };
}

const RENDERED_CHARTS: ReadonlySet<string> = new Set([
  "kore-observability-config",
]);

function namesWithMovedValues(base: Catalog, head: Catalog): string[] {
  const names = new Set(
    [...base.components, ...head.components].map((component) => component.name),
  );
  return [...names].filter(
    (name) => valuesOf(byName(base, name)) !== valuesOf(byName(head, name)),
  );
}

function ownsChangedFile(
  component: CatalogComponent,
  changed: readonly string[],
): boolean {
  const chart = component.chart;
  return (
    component.kind === "local-chart" &&
    typeof chart === "string" &&
    (changed.includes(`${chart}/values.yaml`) ||
      layerPaths(component).some((layer) => changed.includes(layer)))
  );
}

function namesOwningChanges(
  changed: readonly string[],
  base: Catalog,
  head: Catalog,
): string[] {
  const names = new Set(
    [...base.components, ...head.components]
      .filter((component) => ownsChangedFile(component, changed))
      .map((component) => component.name),
  );
  return [...names];
}

export function valuesFlagsOf(catalog: Catalog, name: string): string[] {
  const component = catalog.components.find(
    (candidate) => candidate.name === name,
  );
  return Object.values(component?.valuesFlags ?? {});
}

export interface Overlay {
  readonly features: Readonly<Record<string, boolean>>;
  readonly componentValues?: Readonly<Record<string, readonly string[]>>;
}

const CHART_CONTENT = /^(?:(?:crds|templates|charts)\/|Chart\.yaml$)/u;

export function layersAt(
  component: CatalogComponent,
  overlayValues: readonly string[],
  features: Readonly<Record<string, boolean>>,
  root: string,
): string[] | undefined {
  requireComponentNormalized(component);
  const flags = component.valuesFlags ?? {};
  const declared = [
    ...layerPaths(component),
    ...overlayValues.map((layer) =>
      requireNormalized(layer, `overlay values path of ${component.name}`),
    ),
  ];
  if (
    declared.some(
      (path) =>
        path.startsWith(root) && CHART_CONTENT.test(path.slice(root.length)),
    )
  ) {
    return undefined;
  }
  const layers = declared.filter((path) => {
    const flag = flags[path];
    return flag === undefined || features[flag] === true;
  });
  return layers.every((path) => path.startsWith(root))
    ? layers.map((path) => path.slice(root.length))
    : undefined;
}

export function layersOfOthers(
  name: string,
  catalogs: readonly Catalog[],
  overlays: readonly Overlay[],
): Set<string> {
  const consumed = new Set<string>();
  for (const overlay of overlays) {
    requireOverlayNormalized(overlay);
  }
  for (const catalog of catalogs) {
    requireCatalogNormalized(catalog);
    for (const component of catalog.components) {
      if (component.name !== name) {
        for (const layer of layerPaths(component)) {
          consumed.add(layer);
        }
      }
    }
  }
  for (const overlay of overlays) {
    for (const [other, layers] of Object.entries(
      overlay.componentValues ?? {},
    )) {
      if (other !== name) {
        for (const layer of layers) {
          consumed.add(layer);
        }
      }
    }
  }
  return consumed;
}

function chartReadByOthers(
  name: string,
  chart: string,
  base: Catalog,
  head: Catalog,
): boolean {
  return [...base.components, ...head.components].some(
    (component) => component.name !== name && component.chart === chart,
  );
}

export function valuesMoveScope(
  changed: readonly string[],
  base: Catalog,
  head: Catalog,
): ValuesScope | undefined {
  [base, head].forEach((catalog) => requireCatalogNormalized(catalog));
  return movedValuesScope(changed, base, head);
}

function movedValuesScope(
  changed: readonly string[],
  base: Catalog,
  head: Catalog,
): ValuesScope | undefined {
  const catalogMoved = changed.includes(CATALOG_PATH);
  const names = catalogMoved
    ? namesWithMovedValues(base, head)
    : namesOwningChanges(changed, base, head);
  const [name, ...others] = names;
  if (name === undefined || others.length !== 0) {
    return undefined;
  }
  const before = byName(base, name);
  const after = byName(head, name);
  if (before === undefined || after === undefined) {
    return undefined;
  }
  if (ownedByArgoCd(before) || ownedByArgoCd(after)) {
    return undefined;
  }
  if (
    catalogMoved &&
    canonical(strippedOf(base, name)) !== canonical(strippedOf(head, name))
  ) {
    return undefined;
  }
  if (after.kind !== "local-chart" || typeof after.chart !== "string") {
    return undefined;
  }
  if (!RENDERED_CHARTS.has(name) || after.patches !== undefined) {
    return undefined;
  }
  if (chartReadByOthers(name, after.chart, base, head)) {
    return undefined;
  }
  const root = `${after.chart}/`;
  const layers = [...new Set([...layerPaths(before), ...layerPaths(after)])];
  if (!layers.every((layer) => layer.startsWith(root))) {
    return undefined;
  }
  return { component: name, root, catalogMoved, layers };
}
