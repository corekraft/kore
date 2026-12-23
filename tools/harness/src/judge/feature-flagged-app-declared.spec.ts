import { describe, expect, it, vi } from "vitest";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { NO_GATE_TEXTS } from "./upstream-gate.js";
import { add, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "undercurrent.cockpit-product-card";
const OTHER = "undercurrent.cockpit-ledger";
const NONPROD_FLAGS = "infra/environments/nonprod/flags/undercurrent.json";
const VPS_FLAGS = "infra/environments/vps/flags/undercurrent.json";

const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: {} },
  { environment: "vps", features: {} },
  { environment: "prod", features: {} },
];

const turnOn = (path: string, flag = FLAG) =>
  file(path, [[add(JSON.stringify({ flags: { [flag]: true } }))]]);

const declared = (...entries: { flag: string; environment: string }[]) => ({
  ...NO_GATE_TEXTS,
  appDeclaredOff: entries,
});

const judged = (
  files: ReturnType<typeof turnOn>[],
  gates: ReturnType<typeof declared>,
) =>
  assess(
    "feature-flagged",
    hintsFor("feature-flagged", files, OVERLAYS, [], gates),
    files,
  );

describe("assess feature-flagged passes a turn-on of an app flag that the app declares and prod leaves off", () => {
  it("passes a turn-on in nonprod with no activation entry, when the app declares the flag and prod leaves it off", () => {
    expect(
      judged(
        [turnOn(NONPROD_FLAGS)],
        declared({ flag: FLAG, environment: "nonprod" }),
      ),
    ).toMatchObject({ patternMatches: true });
  });

  it("still refuses a turn-on of a flag the app does not declare", () => {
    expect(judged([turnOn(NONPROD_FLAGS)], declared())).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(NONPROD_FLAGS),
    });
  });

  it("refuses a turn-on in vps when the app declares the flag only for nonprod", () => {
    expect(
      judged(
        [turnOn(VPS_FLAGS)],
        declared({ flag: FLAG, environment: "nonprod" }),
      ),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(VPS_FLAGS),
    });
  });

  it("refuses a turn-on in nonprod's environment.yaml of the flag that the flag file turns on", () => {
    const overlay = file("infra/environments/nonprod/environment.yaml", [
      [add(`  "features": { "${FLAG}": true },`)],
    ]);
    expect(
      judged(
        [turnOn(NONPROD_FLAGS), overlay],
        declared({ flag: FLAG, environment: "nonprod" }),
      ),
    ).toMatchObject({ patternMatches: false });
  });

  it("refuses a turn-on of one declared flag beside an undeclared flag in the same file", () => {
    const both = file(NONPROD_FLAGS, [
      [add(JSON.stringify({ flags: { [FLAG]: true, [OTHER]: true } }))],
    ]);
    expect(
      judged([both], declared({ flag: FLAG, environment: "nonprod" })),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(OTHER),
    });
  });
});

describe("assess feature-flagged says why a declared app flag is not counted off", () => {
  it("names the reason in the mismatch when the app declares the flag and prod has it on", () => {
    const gates = {
      ...NO_GATE_TEXTS,
      appDeclaredOff: [],
      appFlagRefusals: [
        { flag: FLAG, environment: "nonprod", reason: "prod has it on" },
      ],
    };
    expect(judged([turnOn(NONPROD_FLAGS)], gates)).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `${FLAG} in nonprod is not counted off: prod has it on`,
      ),
    });
  });
});
