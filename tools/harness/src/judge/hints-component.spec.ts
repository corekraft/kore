import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  componentGates,
  editsMapping,
  type ComponentGate,
  type ComponentReader,
} from "./component-reach.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import type { FeatureGates } from "./hints-feature.js";
import { upstreamGates } from "./upstream-gate.js";
import { add, ctx, file } from "./tooling.fixtures.js";

vi.mock("./component-reach.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./component-reach.js")>()),
  componentGates: vi.fn(),
  editsMapping: vi.fn(),
}));

vi.mock("./upstream-gate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upstream-gate.js")>()),
  upstreamGates: vi.fn(),
}));

const PATH = "tools/kore/src/cluster/canary-probe.ts";
const SPEC = "tools/kore/src/cluster/canary-probe.spec.ts";
const READER: ComponentReader = {
  components: () => undefined,
  sources: () => undefined,
  importsOf: () => undefined,
};
const REACH: FeatureGates = {
  before: new Map(),
  after: new Map(),
  components: READER,
};
const GATE: ComponentGate = {
  file: PATH,
  component: "kore-canary-prober",
  flag: "canary-prober",
};
const base = (
  environment: string,
  features: Record<string, unknown> | null,
): BaseOverlay => ({ environment, features });
const OFF_OVERLAYS: BaseOverlay[] = [
  base("local", { "canary-prober": false }),
  base("vps", { "canary-prober": false }),
];
const probe = file(PATH, [
  [ctx("export function runCanaryProbe() {"), add("  return 1;")],
]);

beforeEach(() => {
  vi.mocked(componentGates).mockReturnValue({ gates: [] });
  vi.mocked(editsMapping).mockReturnValue(false);
  vi.mocked(upstreamGates).mockReturnValue([]);
});

describe("hintsFor feature-flagged asks the component reader for the diff's non-test sources", () => {
  it("passes the non-test source paths and the flags off everywhere to the reach check", () => {
    const test = file(SPEC, [[ctx("describe("), add("  it();")]]);
    hintsFor("feature-flagged", [probe, test], OFF_OVERLAYS, [], REACH);
    expect(componentGates).toHaveBeenCalledWith(
      [PATH],
      new Set(["canary-prober"]),
      READER,
    );
  });

  it("reports the component gates the reach check returns, and keeps flagPresentAndOff false", () => {
    vi.mocked(componentGates).mockReturnValue({ gates: [GATE] });
    expect(
      hintsFor("feature-flagged", [probe], OFF_OVERLAYS, [], REACH),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: false,
      componentGates: [GATE],
    });
  });

  it("reports no component hint when the reach check refuses", () => {
    expect(
      hintsFor("feature-flagged", [probe], OFF_OVERLAYS, [], REACH),
    ).toStrictEqual({ flags: [], flagPresentAndOff: false });
  });

  it("does not consult the reach check when the diff edits the catalog or an image, which define the component", () => {
    vi.mocked(editsMapping).mockReturnValue(true);
    expect(
      hintsFor("feature-flagged", [probe], OFF_OVERLAYS, [], REACH),
    ).toStrictEqual({ flags: [], flagPresentAndOff: false });
    expect(componentGates).not.toHaveBeenCalled();
  });

  it("does not consult the reach check when an overlay's features cannot be read", () => {
    hintsFor(
      "feature-flagged",
      [probe],
      [base("local", {}), base("vps", null)],
      [],
      REACH,
    );
    expect(componentGates).not.toHaveBeenCalled();
  });
});
