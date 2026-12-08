import { beforeEach, describe, expect, it, vi } from "vitest";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { nonTestSources } from "./source-kind.js";
import {
  offEverywhere,
  upstreamGates,
  type GateTexts,
} from "./upstream-gate.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

vi.mock("./upstream-gate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./upstream-gate.js")>()),
  offEverywhere: vi.fn(),
  upstreamGates: vi.fn(),
}));

const PATH = "tools/kore/src/cli/commands-backup-data.ts";
const SPEC = "tools/kore/src/cli/commands-backup-data.spec.ts";
const ROUTED = "    backup: async () => dataBackupCommand(),";
const OVERLAY = "infra/environments/vps/environment.yaml";
const OFF = new Set(["database-backups"]);
const GATE = {
  name: "dataBackupCommand",
  path: PATH,
  flags: ["database-backups"],
};

const GATES: GateTexts = {
  before: new Map([[PATH, "before"]]),
  after: new Map([[PATH, "after"]]),
};

const base = (
  environment: string,
  features: Record<string, unknown> | null,
): BaseOverlay => ({ environment, features });

const DECLARED_OFF: BaseOverlay[] = [
  base("local", {}),
  base("vps", { "database-backups": false }),
];

const routing = file(PATH, [[ctx("const actions = {"), add(ROUTED)]]);

beforeEach(() => {
  vi.mocked(offEverywhere).mockReturnValue(OFF);
  vi.mocked(upstreamGates).mockReturnValue([]);
});

describe("hintsFor feature-flagged asks the upstream gate reader for the diff's non-test sources", () => {
  it("passes the flags off everywhere and only the non-test sources, with the gate texts", () => {
    const fromSpec = file(SPEC, [[ctx("const actions = {"), add(ROUTED)]]);
    hintsFor("feature-flagged", [routing, fromSpec], DECLARED_OFF, [], GATES);
    expect(offEverywhere).toHaveBeenCalledWith(DECLARED_OFF);
    expect(upstreamGates).toHaveBeenCalledWith(
      nonTestSources([routing, fromSpec]),
      OFF,
      GATES,
    );
    expect(upstreamGates).toHaveBeenCalledWith([routing], OFF, GATES);
  });

  it("reports the gates the reader returns, and keeps flagPresentAndOff false so the verdict decides", () => {
    vi.mocked(upstreamGates).mockReturnValue([GATE]);
    expect(
      hintsFor("feature-flagged", [routing], DECLARED_OFF, [], GATES),
    ).toEqual({
      flags: [],
      flagPresentAndOff: false,
      upstreamGates: [GATE],
    });
  });

  it("reports no gate hint when the reader finds no gate", () => {
    expect(
      hintsFor("feature-flagged", [routing], DECLARED_OFF, [], GATES),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("does not consult the gate reader when an overlay is edited, which the overlay rules decide alone", () => {
    const edited = file(OVERLAY, [[ctx("features:"), del('  "x": 1,')]]);
    expect(
      hintsFor("feature-flagged", [routing, edited], DECLARED_OFF, [], GATES),
    ).toEqual({ flags: [], flagPresentAndOff: false });
    expect(upstreamGates).not.toHaveBeenCalled();
  });

  it("does not consult the gate reader when an overlay's features cannot be read", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [routing],
        [base("local", {}), base("vps", null)],
        [],
        GATES,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
    expect(upstreamGates).not.toHaveBeenCalled();
  });

  it("keeps the overlay-line rule when the diff itself adds a flag line, without consulting the gate reader", () => {
    const flagLine = file(OVERLAY, [
      [ctx('  "features": {'), add('  "database-backups": false,')],
    ]);
    expect(
      hintsFor("feature-flagged", [routing, flagLine], DECLARED_OFF, [], GATES),
    ).toMatchObject({ flagPresentAndOff: true });
    expect(upstreamGates).not.toHaveBeenCalled();
  });
});
