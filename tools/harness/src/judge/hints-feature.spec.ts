import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  componentGates,
  editsMapping,
  NO_COMPONENTS,
  type ComponentGate,
} from "./component-reach.js";
import {
  featureFlaggedGates,
  overlayEditOf,
  overlaysReadable,
  type FeatureGates,
} from "./hints-feature.js";
import { readsFlag } from "./hints-reads.js";
import {
  editsOverlay,
  gatedOverlayEdits,
  NO_OVERLAY_EDIT,
} from "./overlay-edit.js";
import { nonTestSources } from "./source-kind.js";
import { offEverywhere, upstreamGates } from "./upstream-gate.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

vi.mock("./component-reach.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./component-reach.js")>()),
  componentGates: vi.fn(),
  editsMapping: vi.fn(),
}));

vi.mock("./hints-reads.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./hints-reads.js")>()),
  readsFlag: vi.fn(),
}));

vi.mock("./overlay-edit.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./overlay-edit.js")>();
  return {
    ...original,
    editsOverlay: vi.fn(),
    gatedOverlayEdits: vi.fn(),
  };
});

vi.mock("./source-kind.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./source-kind.js")>()),
  nonTestSources: vi.fn(),
}));

vi.mock("./upstream-gate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upstream-gate.js")>()),
  offEverywhere: vi.fn(),
  upstreamGates: vi.fn(),
}));

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const SPEC = "tools/kore/src/cluster/canary-probe.spec.ts";
const OFF = new Set(["canary-prober"]);
const OVERLAYS = [
  { features: { "canary-prober": false } },
  { features: { "canary-prober": false } },
];
const READER = {
  components: () => undefined,
  sources: () => undefined,
  importsOf: () => undefined,
};
const GATES: FeatureGates = { before: new Map(), after: new Map() };
const probe = file(PATH, [
  [ctx("export function runCanaryProbe() {"), add("  return 1;")],
]);
const spec = file(SPEC, [[ctx("describe("), del("  it();")]]);
const gate: ComponentGate = {
  file: PATH,
  component: "kore-canary-prober",
  flag: "canary-prober",
};

beforeEach(() => {
  vi.mocked(nonTestSources).mockReturnValue([probe]);
  vi.mocked(offEverywhere).mockReturnValue(OFF);
  vi.mocked(upstreamGates).mockReturnValue([]);
  vi.mocked(componentGates).mockReturnValue({ gates: [] });
  vi.mocked(editsMapping).mockReturnValue(false);
  vi.mocked(editsOverlay).mockReturnValue(false);
});

describe("overlaysReadable is true only when every overlay's features can be read and none is in the diff", () => {
  it("is true for readable overlays with no overlay edit", () => {
    expect(overlaysReadable([probe], OVERLAYS)).toBe(true);
  });

  it("is false when an overlay's features cannot be read", () => {
    expect(
      overlaysReadable([probe], [{ features: {} }, { features: null }]),
    ).toBe(false);
  });

  it("is false when an overlay file is in the diff", () => {
    const edited = file("infra/environments/vps/environment.yaml", [
      [ctx("features:"), del('  "x": 1,')],
    ]);
    vi.mocked(editsOverlay).mockImplementation((f) => f === edited);
    expect(overlaysReadable([probe, edited], OVERLAYS)).toBe(false);
  });

  it("is false when an overlay edit adds only a componentValues layer", () => {
    const layered = file("infra/environments/vps/environment.yaml", [
      [
        ctx('  "componentValues":'),
        add('      "otel-collector": ["values/otel-disk.yaml"],'),
      ],
    ]);
    vi.mocked(editsOverlay).mockImplementation((f) => f === layered);
    expect(overlaysReadable([probe, layered], OVERLAYS)).toBe(false);
  });

  it("is false when no overlay is given", () => {
    expect(overlaysReadable([probe], [])).toBe(false);
  });
});

describe("overlaysReadable takes an overlay edit only as the reading that gated layers give", () => {
  it("is true for an overlay edit that reads as gated layers, and false for one that does not", () => {
    const layered = file("infra/environments/vps/environment.yaml", [
      [ctx('  "componentValues":'), add('      "otel": ["otel.yaml"],')],
    ]);
    vi.mocked(editsOverlay).mockImplementation((f) => f === layered);
    expect(
      overlaysReadable([probe, layered], OVERLAYS, { ok: true, value: [] }),
    ).toBe(true);
    expect(
      overlaysReadable([probe, layered], OVERLAYS, { ok: false, reason: "" }),
    ).toBe(false);
  });
});

describe("overlayEditOf reads the overlay edit with the base overlay texts, the catalog and the flags the diff reads", () => {
  const CONSTANTS = [{ name: "CANARY_FLAG", flag: "canary-prober" }];
  const READS = () => true;
  const BEFORES = new Map([["infra/environments/vps/environment.yaml", "{}"]]);
  const SOURCES = { befores: BEFORES, catalog: "{}" };

  beforeEach(() => {
    vi.mocked(readsFlag).mockReturnValue(READS);
    vi.mocked(gatedOverlayEdits).mockClear();
    vi.mocked(gatedOverlayEdits).mockReturnValue({ ok: true, value: [] });
  });

  it("refuses like main, reading no layer, when no overlay edit sources are given", () => {
    expect(overlayEditOf([probe], OVERLAYS, CONSTANTS, undefined)).toEqual(
      NO_OVERLAY_EDIT,
    );
    expect(gatedOverlayEdits).not.toHaveBeenCalled();
  });

  it("hands the gated-layer check the base overlay texts, the catalog and the diff's flag reads", () => {
    overlayEditOf([probe], OVERLAYS, CONSTANTS, SOURCES);
    expect(readsFlag).toHaveBeenLastCalledWith([probe], CONSTANTS);
    expect(gatedOverlayEdits).toHaveBeenLastCalledWith(
      [probe],
      BEFORES,
      OVERLAYS,
      "{}",
      READS,
    );
  });

  it("reads the flags the diff reads only from its code, never from an overlay file the diff edits", () => {
    const layered = file("infra/environments/vps/environment.yaml", [
      [
        ctx('  "componentValues":'),
        add('      "prometheus": ["CANARY_FLAG"],'),
      ],
    ]);
    vi.mocked(editsOverlay).mockImplementation((f) => f === layered);
    overlayEditOf([probe, layered], OVERLAYS, CONSTANTS, SOURCES);
    expect(readsFlag).toHaveBeenLastCalledWith([probe], CONSTANTS);
  });

  it("refuses an overlay edit that the same diff pairs with a catalog edit, without reading its layers", () => {
    const layered = file("infra/environments/vps/environment.yaml", [
      [ctx('  "componentValues":'), add('      "otel": ["otel.yaml"],')],
    ]);
    const catalog = file("infra/catalog/components.yaml", [
      [ctx("components:"), add("  - name: otel")],
    ]);
    expect(
      overlayEditOf([layered, catalog], OVERLAYS, CONSTANTS, SOURCES),
    ).toMatchObject({ ok: false });
    expect(gatedOverlayEdits).not.toHaveBeenCalled();
  });
});

describe("overlayEditOf counts a renamed file under both of its names when it pairs an overlay with the catalog", () => {
  beforeEach(() => {
    vi.mocked(gatedOverlayEdits).mockClear();
    vi.mocked(gatedOverlayEdits).mockReturnValue({ ok: true, value: [] });
  });

  it.each([
    [
      "the catalog is renamed away",
      "infra/catalog/components-old.yaml",
      "infra/catalog/components.yaml",
      "infra/environments/vps/environment.yaml",
      "infra/environments/vps/environment.yaml",
    ],
    [
      "the overlay is renamed away",
      "infra/catalog/components.yaml",
      "infra/catalog/components.yaml",
      "infra/environments/vps/environment-old.yaml",
      "infra/environments/vps/environment.yaml",
    ],
  ])(
    "refuses an overlay edit paired with a catalog edit when %s, without reading its layers",
    (_, catalogPath, catalogBefore, overlayPath, overlayBefore) => {
      const catalog = file(catalogPath, [], catalogBefore);
      const overlay = file(overlayPath, [], overlayBefore);
      const reading = overlayEditOf([overlay, catalog], OVERLAYS, [], {
        befores: new Map(),
        catalog: "{}",
      });
      expect(reading.ok ? "" : reading.reason).toContain(
        "together, so the valuesFlags that gate an added layer cannot be read",
      );
      expect(gatedOverlayEdits).not.toHaveBeenCalled();
    },
  );
});

describe("featureFlaggedGates passes the non-test sources to both checks, with the flags off in every overlay", () => {
  it("passes the sources that nonTestSources returns, not the raw changed files, to the reach check", () => {
    featureFlaggedGates([probe, spec], OVERLAYS, {
      ...GATES,
      components: READER,
    });
    expect(nonTestSources).toHaveBeenCalledWith([probe, spec]);
    expect(componentGates).toHaveBeenCalledWith([PATH], OFF, READER);
  });

  it("passes the non-test sources and the flags off everywhere to the upstream check, not the raw changed files", () => {
    featureFlaggedGates([probe, spec], OVERLAYS, GATES);
    expect(upstreamGates).toHaveBeenCalledWith([probe], OFF, GATES);
  });

  it("uses the reader that finds nothing when the gate texts name no components", () => {
    featureFlaggedGates([probe], OVERLAYS, GATES);
    expect(componentGates).toHaveBeenCalledWith([PATH], OFF, NO_COMPONENTS);
  });

  it("reports the reach the check returns", () => {
    vi.mocked(componentGates).mockReturnValue({ gates: [gate] });
    expect(featureFlaggedGates([probe], OVERLAYS, GATES).reached).toStrictEqual(
      [gate],
    );
  });

  it("reports no reach and does not consult the reach check when the diff edits a mapping file", () => {
    vi.mocked(editsMapping).mockReturnValue(true);
    expect(featureFlaggedGates([probe], OVERLAYS, GATES)).toStrictEqual({
      upstream: [],
      reached: [],
    });
    expect(componentGates).not.toHaveBeenCalled();
  });

  it("reports nothing and consults neither check when an overlay cannot be read", () => {
    expect(
      featureFlaggedGates([probe], [{ features: null }], GATES),
    ).toStrictEqual({ upstream: [], reached: [] });
    expect(componentGates).not.toHaveBeenCalled();
    expect(upstreamGates).not.toHaveBeenCalled();
  });
});
