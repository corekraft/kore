import { describe, expect, it } from "vitest";
import { hintsFor, type BaseOverlay } from "./hints.js";
import type { GateTexts } from "./upstream-gate.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";

const PATH = "tools/kore/src/cli/commands-backup-data.ts";
const SPEC = "tools/kore/src/cli/commands-backup-data.spec.ts";
const ROUTED = "    backup: async () => dataBackupCommand(),";
const OVERLAY = "infra/environments/vps/environment.yaml";

const REFUSING = [
  "function notBuilt(subject: string, flag: string, ticket: number): Error {",
  "  return new Error(`${subject} is not built yet, gated by ${flag}, built by #${ticket}`);",
  "}",
  "",
  "export function dataBackupCommand(): never {",
  '  throw notBuilt("kore data backup", "database-backups", 1649);',
  "}",
  "",
].join("\n");

const GATES: GateTexts = {
  before: new Map([[PATH, REFUSING]]),
  after: new Map([[PATH, REFUSING]]),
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

describe("hintsFor feature-flagged reports an upstream gate for a diff that calls a refusal", () => {
  it("lists the gate and keeps flagPresentAndOff false, so the verdict decides", () => {
    expect(
      hintsFor("feature-flagged", [routing], DECLARED_OFF, [], GATES),
    ).toEqual({
      flags: [],
      flagPresentAndOff: false,
      upstreamGates: [
        { name: "dataBackupCommand", path: PATH, flags: ["database-backups"] },
      ],
    });
  });

  it("reports no gate when the call comes from a test file", () => {
    const fromSpec = file(SPEC, [[ctx("const actions = {"), add(ROUTED)]]);
    expect(
      hintsFor(
        "feature-flagged",
        [file(PATH, [[ctx("x")]]), fromSpec],
        DECLARED_OFF,
        [],
        GATES,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("reports no gate when the flag is on in an overlay", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [routing],
        [base("local", {}), base("vps", { "database-backups": true })],
        [],
        GATES,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("reports no gate when an overlay is edited, which the overlay rules decide alone", () => {
    const edited = file(OVERLAY, [[ctx("features:"), del('  "x": 1,')]]);
    expect(
      hintsFor("feature-flagged", [routing, edited], DECLARED_OFF, [], GATES),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("reports no gate when an overlay's features cannot be read", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [routing],
        [base("local", {}), base("vps", null)],
        [],
        GATES,
      ),
    ).toEqual({ flags: [], flagPresentAndOff: false });
  });

  it("keeps the overlay-line rule when the diff itself adds a flag line", () => {
    const flagLine = file(OVERLAY, [
      [ctx('  "features": {'), add('  "database-backups": false,')],
    ]);
    expect(
      hintsFor("feature-flagged", [routing, flagLine], DECLARED_OFF, [], GATES),
    ).toMatchObject({ flagPresentAndOff: true });
  });
});
