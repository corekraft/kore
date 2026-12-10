import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentGate } from "./component-reach.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import {
  featureFlaggedGates,
  overlayEditOf,
  type FeatureGates,
} from "./hints-feature.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./hints-feature.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./hints-feature.js")>()),
  featureFlaggedGates: vi.fn(),
  overlaysReadable: vi.fn(() => false),
  overlayEditOf: vi.fn(),
}));

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const GATE: ComponentGate = {
  file: PATH,
  component: "kore-canary-prober",
  flag: "canary-prober",
};
const GATES: FeatureGates = { before: new Map(), after: new Map() };
const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: { "canary-prober": false } },
  { environment: "vps", features: { "canary-prober": false } },
];
const probe = file(PATH, [
  [ctx("export function runCanaryProbe() {"), add("  return 1;")],
]);

beforeEach(() => {
  vi.mocked(featureFlaggedGates).mockReturnValue({ upstream: [], reached: [] });
  vi.mocked(overlayEditOf).mockReturnValue({ ok: true, value: [] });
});

describe("hintsFor feature-flagged names the overlay edit refusal only when its sources are given", () => {
  it("names the refusal with the sources, and none without them", () => {
    vi.mocked(overlayEditOf).mockReturnValue({ ok: false, reason: "R" });
    const SOURCES = { catalog: "{}", befores: new Map<string, string>() };
    expect(
      hintsFor("feature-flagged", [probe], OVERLAYS, [], {
        ...GATES,
        overlayEdit: SOURCES,
      }),
    ).toMatchObject({ overlayEditRefusal: "R" });
    expect(
      hintsFor("feature-flagged", [probe], OVERLAYS, [], GATES),
    ).not.toHaveProperty("overlayEditRefusal");
  });
});

describe("hintsFor feature-flagged hands the result of the feature gates to the hint", () => {
  it("asks the feature gates for the changed files, the overlays and the gate texts", () => {
    hintsFor("feature-flagged", [probe], OVERLAYS, [], GATES);
    expect(featureFlaggedGates).toHaveBeenCalledWith([probe], OVERLAYS, GATES, {
      ok: true,
      value: [],
    });
  });

  it("reports the component gates in their own key, and keeps flagPresentAndOff false", () => {
    vi.mocked(featureFlaggedGates).mockReturnValue({
      upstream: [],
      reached: [GATE],
    });
    expect(
      hintsFor("feature-flagged", [probe], OVERLAYS, [], GATES),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: false,
      componentGates: [GATE],
    });
  });

  it("reports no component key when the feature gates find none", () => {
    expect(
      hintsFor("feature-flagged", [probe], OVERLAYS, [], GATES),
    ).toStrictEqual({ flags: [], flagPresentAndOff: false });
  });

  it("reports the upstream gates and the component gates in their own keys, side by side", () => {
    const upstream = {
      name: "dataBackupCommand",
      path: PATH,
      flags: ["database-backups"],
    };
    vi.mocked(featureFlaggedGates).mockReturnValue({
      upstream: [upstream],
      reached: [GATE],
    });
    expect(
      hintsFor("feature-flagged", [probe], OVERLAYS, [], GATES),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: false,
      upstreamGates: [upstream],
      componentGates: [GATE],
    });
  });
});
