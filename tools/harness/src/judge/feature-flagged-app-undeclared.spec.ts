import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { add, del, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "undercurrent.cockpit-screen";
const OTHER = "undercurrent.cockpit-ledger";
const NONPROD_FLAGS = "infra/environments/nonprod/flags/undercurrent.json";
const VPS_FLAGS = "infra/environments/vps/flags/undercurrent.json";
const LOCAL_FLAGS = "infra/environments/local/flags/undercurrent.json";
const ACTIVATIONS = "infra/activations.yaml";

const EMPTY: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: {} },
  { environment: "vps", features: {} },
];

const DECLARED_OFF: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: { [FLAG]: false, [OTHER]: false } },
  { environment: "vps", features: {} },
];

const json = (flags: Record<string, boolean>) => JSON.stringify({ flags });

const flagsFile = (
  path: string,
  before: Record<string, boolean>,
  after: Record<string, boolean>,
) => file(path, [[del(json(before)), add(json(after))]]);

const addedFlagsFile = (path: string, flags: Record<string, boolean>) =>
  file(path, [[add(json(flags))]]);

const records = (...entries: [string, string][]) =>
  file(
    ACTIVATIONS,
    entries.map(([flag, environment]) => [
      add(`    "flag": "${flag}",`),
      add(`    "environment": "${environment}",`),
    ]),
  );

const judged = (files: ChangedFile[], overlays: BaseOverlay[] = EMPTY) =>
  assess(
    "feature-flagged",
    hintsFor("feature-flagged", files, overlays),
    files,
  );

describe("assess feature-flagged refuses a diff that turns on an app flag no file declares, and names the flags file it looked in", () => {
  it("refuses a turn-on of an undeclared app flag, naming the flags file of the diff", () => {
    const turnOn = addedFlagsFile(NONPROD_FLAGS, { [FLAG]: true });
    expect(judged([turnOn])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(NONPROD_FLAGS),
    });
  });

  it("gives the refusal in full, with the flags file it looked in and the fix", () => {
    const turnOn = addedFlagsFile(NONPROD_FLAGS, { [FLAG]: true });
    expect(judged([turnOn]).patternMismatch).toBe(
      `feature-flagged, but the diff turns on ${FLAG} in nonprod, and no file declares it. The tool looked in ${NONPROD_FLAGS}. Declare each flag in that file with the value off in one change, then turn it on in a later change with its activation entry`,
    );
  });

  it("refuses the same turn-on even with its activation entry, naming the flags file of the diff", () => {
    const turnOn = addedFlagsFile(NONPROD_FLAGS, { [FLAG]: true });
    expect(judged([turnOn, records([FLAG, "nonprod"])])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(NONPROD_FLAGS),
    });
  });

  it("names the environment of the diff, not another environment's flags file", () => {
    const turnOn = addedFlagsFile(VPS_FLAGS, { [FLAG]: true });
    const reason = judged([turnOn]).patternMismatch ?? "";
    expect(reason).toContain("vps");
    expect(reason).toContain(VPS_FLAGS);
    expect(reason).not.toContain(NONPROD_FLAGS);
  });

  it("names the flag that no file declares", () => {
    const turnOn = addedFlagsFile(LOCAL_FLAGS, { [FLAG]: true });
    expect(judged([turnOn]).patternMismatch).toContain(FLAG);
  });

  it("keeps the generic refusal for a declared app flag turned on with no activation entry", () => {
    const turnOn = flagsFile(
      NONPROD_FLAGS,
      { [FLAG]: false, [OTHER]: false },
      { [FLAG]: true, [OTHER]: false },
    );
    expect(judged([turnOn], DECLARED_OFF).patternMismatch).toBe(
      "feature-flagged, but the diff adds no flag that is off in an environment overlay, and reads no declared flag that is off in every overlay",
    );
  });
});

describe("assess feature-flagged on a diff that adds an app flag off in local, vps and nonprod together", () => {
  it("passes the pattern check, as the same add in one flags file does", () => {
    const addOff = [
      addedFlagsFile(LOCAL_FLAGS, { [FLAG]: false }),
      addedFlagsFile(VPS_FLAGS, { [FLAG]: false }),
      addedFlagsFile(NONPROD_FLAGS, { [FLAG]: false }),
    ];
    expect(judged(addOff)).toMatchObject({ patternMatches: true });
  });
});
