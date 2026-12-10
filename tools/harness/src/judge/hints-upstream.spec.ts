import { beforeEach, describe, expect, it, vi } from "vitest";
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

const PATH = "tools/kore/src/cli/commands-backup-data.ts";
const SPEC = "tools/kore/src/cli/commands-backup-data.spec.ts";
const OVERLAY = "infra/environments/vps/environment.yaml";
const ROUTED = "    backup: async () => dataBackupCommand(),";
const GATE = {
  name: "dataBackupCommand",
  path: PATH,
  flags: ["database-backups"],
};
const GATES: FeatureGates = {
  before: new Map([[PATH, "before"]]),
  after: new Map([[PATH, "after"]]),
};
const DECLARED_OFF: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "vps", features: { "database-backups": false } },
];

const routing = file(PATH, [[ctx("const actions = {"), add(ROUTED)]]);
const fromSpec = file(SPEC, [[ctx("const actions = {"), add(ROUTED)]]);

beforeEach(() => {
  vi.mocked(featureFlaggedGates).mockReturnValue({ upstream: [], reached: [] });
  vi.mocked(overlayEditOf).mockReturnValue({ ok: true, value: [] });
});

describe("hintsFor feature-flagged reports the upstream gates that the feature gate check finds", () => {
  it("asks the feature gate check for the changed files, the overlays and the gate texts", () => {
    hintsFor("feature-flagged", [routing, fromSpec], DECLARED_OFF, [], GATES);
    expect(featureFlaggedGates).toHaveBeenCalledWith(
      [routing, fromSpec],
      DECLARED_OFF,
      GATES,
      { ok: true, value: [] },
    );
  });

  it("reports the upstream gates in their own key, and keeps flagPresentAndOff false so the verdict decides", () => {
    vi.mocked(featureFlaggedGates).mockReturnValue({
      upstream: [GATE],
      reached: [],
    });
    expect(
      hintsFor("feature-flagged", [routing], DECLARED_OFF, [], GATES),
    ).toStrictEqual({
      flags: [],
      flagPresentAndOff: false,
      upstreamGates: [GATE],
    });
  });

  it("reports no upstream gate key when the check finds no upstream gate", () => {
    expect(
      hintsFor("feature-flagged", [routing], DECLARED_OFF, [], GATES),
    ).toStrictEqual({ flags: [], flagPresentAndOff: false });
  });

  it("keeps the overlay-line rule when the diff adds a flag line, without consulting the gate check", () => {
    const flagLine = file(OVERLAY, [
      [ctx('  "features": {'), add('  "database-backups": false,')],
    ]);
    expect(
      hintsFor("feature-flagged", [routing, flagLine], DECLARED_OFF, [], GATES),
    ).toMatchObject({ flagPresentAndOff: true });
    expect(featureFlaggedGates).not.toHaveBeenCalled();
  });
});
