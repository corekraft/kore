export const CATALOG_PATH = "infra/catalog/components.yaml";

export interface CatalogComponent {
  readonly name: string;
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
  return canonical(component?.values ?? []);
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

const EXTRA_HELM_ARGS = new Set([
  "kore-config-delivery",
  "kore-platform-config",
  "kore-platform-backstage",
  "kore-golden-path-delivery",
  "kore-postgresql-api",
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
      (component.values ?? []).some((layer) => changed.includes(layer)))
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

export function valuesMoveScope(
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
  if (
    catalogMoved &&
    canonical(strippedOf(base, name)) !== canonical(strippedOf(head, name))
  ) {
    return undefined;
  }
  if (after.kind !== "local-chart" || typeof after.chart !== "string") {
    return undefined;
  }
  if (EXTRA_HELM_ARGS.has(name) || after.patches !== undefined) {
    return undefined;
  }
  const root = `${after.chart}/`;
  const layers = [
    ...new Set([...(before.values ?? []), ...(after.values ?? [])]),
  ];
  if (!layers.every((layer) => layer.startsWith(root))) {
    return undefined;
  }
  return { component: name, root, catalogMoved, layers };
}
