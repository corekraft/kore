import { beforeEach, describe, expect, it, vi } from "vitest";
import { compareOutsideValues } from "./overlay-features.js";
import {
  addedLayers,
  catalogComponents,
  gatedLayers,
  type CatalogComponent,
} from "./overlay-layers.js";

vi.mock("./overlay-features.js", () => ({ compareOutsideValues: vi.fn() }));

const sameOutside = vi.mocked(compareOutsideValues);

const overlay = (componentValues: unknown): string =>
  JSON.stringify({ name: "vps", features: {}, componentValues });

const PROM = "infra/environments/common/values/prometheus.yaml";
const RELOAD = "infra/environments/common/values/prometheus-reload.yaml";
const OTEL = "infra/environments/common/values/otel.yaml";

beforeEach(() => {
  sameOutside.mockReset();
  sameOutside.mockReturnValue("same");
});

describe("addedLayers reads the componentValues layers an overlay edit adds", () => {
  it("reads a layer added to a component as an added layer of that component", () => {
    const before = overlay({ prometheus: [PROM] });
    const after = overlay({ prometheus: [PROM, RELOAD] });
    expect(addedLayers(before, after)).toStrictEqual({
      ok: true,
      value: [{ component: "prometheus", path: RELOAD }],
    });
  });

  it("reads each layer added to several components in the order the overlay lists them", () => {
    const before = overlay({ prometheus: [PROM] });
    const after = overlay({ prometheus: [PROM, RELOAD], otel: [OTEL] });
    expect(addedLayers(before, after)).toStrictEqual({
      ok: true,
      value: [
        { component: "prometheus", path: RELOAD },
        { component: "otel", path: OTEL },
      ],
    });
  });

  it("reads a component the head adds as all of its layers added", () => {
    const before = overlay({});
    const after = overlay({ otel: [OTEL] });
    expect(addedLayers(before, after)).toStrictEqual({
      ok: true,
      value: [{ component: "otel", path: OTEL }],
    });
  });

  it("reads no layer when the componentValues block is unchanged", () => {
    const text = overlay({ prometheus: [PROM] });
    expect(addedLayers(text, text)).toStrictEqual({ ok: true, value: [] });
  });

  it("reads a layer inserted between existing layers as added, keeping the existing order", () => {
    const before = overlay({ prometheus: [PROM, OTEL] });
    const after = overlay({ prometheus: [PROM, RELOAD, OTEL] });
    expect(addedLayers(before, after)).toStrictEqual({
      ok: true,
      value: [{ component: "prometheus", path: RELOAD }],
    });
  });
});

describe("addedLayers refuses an overlay edit it cannot read as a pure addition", () => {
  it("refuses when a value outside componentValues changes", () => {
    sameOutside.mockReturnValue("different");
    const result = addedLayers(overlay({}), overlay({ otel: [OTEL] }));
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toContain("outside componentValues");
  });

  it("refuses when either overlay text cannot be read", () => {
    sameOutside.mockReturnValue("unreadable");
    const result = addedLayers(undefined, overlay({ otel: [OTEL] }));
    expect(result.ok).toBe(false);
  });

  it("refuses when an existing layer is removed, since only additions are read", () => {
    const before = overlay({ prometheus: [PROM, RELOAD] });
    const after = overlay({ prometheus: [PROM] });
    expect(addedLayers(before, after).ok).toBe(false);
  });

  it("refuses when an existing layer moves, since the order of layers changes", () => {
    const before = overlay({ prometheus: [PROM, RELOAD] });
    const after = overlay({ prometheus: [RELOAD, PROM] });
    expect(addedLayers(before, after).ok).toBe(false);
  });

  it("refuses when a component's layers are removed with the component", () => {
    const before = overlay({ otel: [OTEL] });
    const after = overlay({});
    expect(addedLayers(before, after).ok).toBe(false);
  });

  it("refuses when a componentValues entry is not a list of layer paths", () => {
    const result = addedLayers(overlay({}), overlay({ prometheus: PROM }));
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toContain("componentValues");
  });
});

describe("catalogComponents reads the components of the catalog with their valuesFlags", () => {
  const CATALOG = JSON.stringify({
    $schema: "./schemas/components.schema.json",
    components: [
      { name: "prometheus", valuesFlags: { [RELOAD]: "collector-health" } },
      { name: "otel" },
    ],
  });

  it("reads each component with the valuesFlags entries the catalog names", () => {
    expect(catalogComponents(CATALOG)).toStrictEqual({
      ok: true,
      value: [
        { name: "prometheus", valuesFlags: { [RELOAD]: "collector-health" } },
        { name: "otel" },
      ],
    });
  });

  it("reads the declaration that a component's layers are filtered by valuesFlags", () => {
    const declared = JSON.stringify({
      components: [
        {
          name: "prometheus",
          valuesFlags: { [RELOAD]: "collector-health" },
          layersFilteredByValuesFlags: true,
        },
      ],
    });
    expect(catalogComponents(declared)).toStrictEqual({
      ok: true,
      value: [
        {
          name: "prometheus",
          valuesFlags: { [RELOAD]: "collector-health" },
          layersFilteredByValuesFlags: true,
        },
      ],
    });
  });

  it("refuses when the catalog text cannot be read at the base commit", () => {
    const result = catalogComponents(undefined);
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.reason).toContain(
      "infra/catalog/components.yaml",
    );
  });

  it("refuses when the catalog is not JSON, so no flag can be read", () => {
    expect(catalogComponents("components:\n  - name: otel").ok).toBe(false);
  });

  it("refuses when the catalog has no components list", () => {
    expect(catalogComponents('{"versions": {}}').ok).toBe(false);
  });

  it("refuses when the catalog is JSON but not an object, so it has no components list", () => {
    expect(catalogComponents("null").ok).toBe(false);
    expect(catalogComponents("[1, 2]").ok).toBe(false);
  });
});

describe("gatedLayers names the flag each added layer's valuesFlags entry gives", () => {
  const components: CatalogComponent[] = [
    {
      name: "prometheus",
      valuesFlags: { [RELOAD]: "collector-health" },
      layersFilteredByValuesFlags: true,
    },
    { name: "otel" },
  ];

  it("names the flag that gates an added layer, and that its component filters its layers", () => {
    expect(
      gatedLayers([{ component: "prometheus", path: RELOAD }], components),
    ).toStrictEqual([
      {
        component: "prometheus",
        path: RELOAD,
        flag: "collector-health",
        filtered: true,
      },
    ]);
  });

  it("leaves a layer with no valuesFlags entry with no flag, and still names its component's filter", () => {
    expect(
      gatedLayers([{ component: "prometheus", path: PROM }], components),
    ).toStrictEqual([
      { component: "prometheus", path: PROM, flag: undefined, filtered: true },
    ]);
  });

  it("leaves a layer of a component the catalog does not list unfiltered, with no flag", () => {
    expect(
      gatedLayers([{ component: "loki", path: RELOAD }], components),
    ).toStrictEqual([
      { component: "loki", path: RELOAD, flag: undefined, filtered: false },
    ]);
  });

  it("keeps a layer's flag apart from the same path under another component", () => {
    const other: CatalogComponent[] = [{ name: "otel" }, ...components];
    expect(
      gatedLayers([{ component: "otel", path: RELOAD }], other),
    ).toStrictEqual([
      { component: "otel", path: RELOAD, flag: undefined, filtered: false },
    ]);
  });

  it("marks a layer unfiltered when its component does not declare the filter, even with a valuesFlags entry", () => {
    const undeclared: CatalogComponent[] = [
      { name: "oci", valuesFlags: { [RELOAD]: "collector-health" } },
    ];
    expect(
      gatedLayers([{ component: "oci", path: RELOAD }], undeclared),
    ).toStrictEqual([
      {
        component: "oci",
        path: RELOAD,
        flag: "collector-health",
        filtered: false,
      },
    ]);
  });
});
