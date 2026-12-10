import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  componentGates,
  editsMapping,
  NO_COMPONENTS,
  type ComponentGate,
} from "./component-reach.js";
import {
  featureFlaggedGates,
  overlaysReadable,
  type FeatureGates,
} from "./hints-feature.js";
import { featuresOf } from "./overlay-features.js";
import { nonTestSources } from "./source-kind.js";
import { offEverywhere, upstreamGates } from "./upstream-gate.js";
import { add, ctx, del, file, withSides } from "./tooling.fixtures.js";
import type { ChangedFile } from "./diff.js";

vi.mock("./overlay-features.js", () => ({ featuresOf: vi.fn() }));

vi.mock("./component-reach.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./component-reach.js")>()),
  componentGates: vi.fn(),
  editsMapping: vi.fn(),
}));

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
const VPS_OVERLAY = "infra/environments/vps/environment.yaml";
const OFF = new Set(["canary-prober"]);
const OVERLAYS = [
  { environment: "local", features: { "canary-prober": false } },
  { environment: "vps", features: { "canary-prober": false } },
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

const LISTS_ONE_LAYER =
  '{"features": {"canary-prober": false}, "values": ["a.yaml"]}';
const LISTS_TWO_LAYERS =
  '{"features": {"canary-prober": false}, "values": ["a.yaml", "b.yaml"]}';

const layerEdit = (
  sides: { before?: string | undefined; after?: string | undefined },
  change: Partial<ChangedFile> = {},
): ChangedFile => ({
  ...withSides(
    file(VPS_OVERLAY, [[ctx('  "values": ['), add('    "b.yaml",')]]),
    sides.before,
    sides.after,
  ),
  ...change,
});

beforeEach(() => {
  vi.mocked(featuresOf).mockImplementation((text) =>
    text === undefined
      ? null
      : ((JSON.parse(text) as { features?: Record<string, unknown> })
          .features ?? {}),
  );
  vi.mocked(nonTestSources).mockReturnValue([probe]);
  vi.mocked(offEverywhere).mockReturnValue(OFF);
  vi.mocked(upstreamGates).mockReturnValue([]);
  vi.mocked(componentGates).mockReturnValue({ gates: [] });
  vi.mocked(editsMapping).mockReturnValue(false);
});

describe("overlaysReadable is true only when every overlay's features can be read and no overlay edit changes a feature value", () => {
  it("is true for readable overlays with no overlay edit", () => {
    expect(overlaysReadable([probe], OVERLAYS)).toBe(true);
  });

  it("is false when an overlay's features cannot be read", () => {
    expect(
      overlaysReadable(
        [probe],
        [
          { environment: "local", features: {} },
          { environment: "vps", features: null },
        ],
      ),
    ).toBe(false);
  });

  it("is false when no overlay is given", () => {
    expect(overlaysReadable([probe], [])).toBe(false);
  });
});

describe("overlaysReadable reads an overlay edit by the feature values it changes", () => {
  it("is true when an overlay edit lists a values layer and changes no feature value", () => {
    const edit = layerEdit({
      before: LISTS_ONE_LAYER,
      after: LISTS_TWO_LAYERS,
    });
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(true);
  });

  it("is false when an overlay edit makes a flag on that the base has off", () => {
    const edit = layerEdit({
      before: LISTS_ONE_LAYER,
      after: '{"features": {"canary-prober": true}, "values": ["a.yaml"]}',
    });
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(false);
  });

  it("is false when an overlay edit adds a flag the base does not declare", () => {
    const edit = layerEdit({
      before: LISTS_ONE_LAYER,
      after:
        '{"features": {"canary-prober": false, "other": true}, "values": ["a.yaml"]}',
    });
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(false);
  });

  it("is false when an overlay edit removes the flag the base declares off", () => {
    const edit = layerEdit({
      before: LISTS_ONE_LAYER,
      after: '{"values": ["a.yaml"]}',
    });
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(false);
  });

  it("is false when an overlay edit has no head text to read", () => {
    const edit = layerEdit({ before: LISTS_ONE_LAYER });
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(false);
  });
});

describe("overlaysReadable refuses an overlay edit it cannot read", () => {
  it("is false when the diff adds an overlay, since no base overlay names it", () => {
    const edit = layerEdit(
      { before: undefined, after: LISTS_TWO_LAYERS },
      { status: "added" },
    );
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(false);
  });

  it("is false when the diff renames an overlay", () => {
    const edit = layerEdit(
      { before: LISTS_ONE_LAYER, after: LISTS_TWO_LAYERS },
      {
        status: "renamed",
        previousPath: "infra/environments/vps/old-environment.yaml",
      },
    );
    expect(overlaysReadable([probe, edit], OVERLAYS)).toBe(false);
  });

  it("is false when no base overlay names the environment the edit touches", () => {
    const edit = layerEdit({
      before: LISTS_ONE_LAYER,
      after: LISTS_TWO_LAYERS,
    });
    expect(
      overlaysReadable([probe, edit], [{ environment: "local", features: {} }]),
    ).toBe(false);
  });

  it("is false when no overlay is given", () => {
    expect(overlaysReadable([probe], [])).toBe(false);
  });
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
      featureFlaggedGates(
        [probe],
        [{ environment: "vps", features: null }],
        GATES,
      ),
    ).toStrictEqual({ upstream: [], reached: [] });
    expect(componentGates).not.toHaveBeenCalled();
    expect(upstreamGates).not.toHaveBeenCalled();
  });
});
