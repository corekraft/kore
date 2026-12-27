import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { add, del, file } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "undercurrent.cockpit-screen";
const OTHER = "undercurrent.cockpit-ledger";
const FLAGS_FILE = "infra/environments/nonprod/flags/undercurrent.json";

const DECLARED: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: { [FLAG]: false, [OTHER]: false } },
  { environment: "vps", features: {} },
];

const json = (flags: Record<string, boolean>) => JSON.stringify({ flags });

const flagsFile = (
  before: Record<string, boolean>,
  after: Record<string, boolean>,
) => file(FLAGS_FILE, [[del(json(before)), add(json(after))]]);

const records = (...entries: [string, string][]) =>
  file(
    "infra/activations.yaml",
    entries.map(([flag, environment]) => [
      add(`    "flag": "${flag}",`),
      add(`    "environment": "${environment}",`),
    ]),
  );

const FLIP_ON = flagsFile(
  { [FLAG]: false, [OTHER]: false },
  { [FLAG]: true, [OTHER]: false },
);
const FLIP_TWO = flagsFile(
  { [FLAG]: false, [OTHER]: false },
  { [FLAG]: true, [OTHER]: true },
);
const ADD_OFF = flagsFile({ [FLAG]: false }, { [FLAG]: false, [OTHER]: false });

const accepted = (files: ChangedFile[]) =>
  hintsFor("feature-flagged", files, DECLARED).flagPresentAndOff;

describe("hintsFor feature-flagged accepts a flip of one declared app flag in one flags file only with its activation entry", () => {
  it("accepts a flip of a declared app flag that adds its activation entry, and reads only the flag that changed", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [FLIP_ON, records([FLAG, "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({
      flagPresentAndOff: true,
      flags: [{ flag: FLAG, environment: "nonprod", value: true }],
    });
  });

  it("refuses the same flip when the diff adds no activation entry", () => {
    expect(accepted([FLIP_ON, records()])).toBe(false);
  });

  it("refuses the flip when its activation entry names another environment", () => {
    expect(accepted([FLIP_ON, records([FLAG, "vps"])])).toBe(false);
  });

  it("refuses a flip of two app flags, even when both have entries", () => {
    expect(
      accepted([FLIP_TWO, records([FLAG, "nonprod"], [OTHER, "nonprod"])]),
    ).toBe(false);
  });

  it("accepts an app flag that a diff adds off in one flags file", () => {
    expect(accepted([ADD_OFF])).toBe(true);
  });
});
