import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { assess } from "./verdict.js";
import { add, ctx, del, file, type Line } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "undercurrent.cockpit-screen";
const OTHER = "undercurrent.cockpit-ledger";
const MISSING = "undercurrent.cockpit-missing";
const CATALOG = "gateway";
const FLAGS_FILE = "infra/environments/nonprod/flags/undercurrent.json";
const OVERLAY_FILE = "infra/environments/nonprod/environment.yaml";
const ACTIVATIONS = "infra/activations.yaml";

const DECLARED: BaseOverlay[] = [
  { environment: "local", features: {} },
  {
    environment: "nonprod",
    features: { [FLAG]: false, [OTHER]: false, [CATALOG]: false },
  },
  { environment: "vps", features: {} },
];

const records = (...entries: [string, string][]): ChangedFile =>
  file(
    ACTIVATIONS,
    entries.map(([flag, environment]): Line[] => [
      add(`    "flag": "${flag}",`),
      add(`    "environment": "${environment}",`),
    ]),
  );

const source = (path: string, text: string): ChangedFile =>
  file(path, [[ctx("export {};"), add(text)]]);

const readsFlag = (name: string): ChangedFile =>
  source(
    "tools/kore/src/cockpit/screen.ts",
    `if (flags.isEnabled("${name}")) {`,
  );

const ADD_OFF = file(FLAGS_FILE, [
  [ctx('{ "flags": {'), add(`  "${OTHER}": false`)],
]);

const FLIP_ON = file(FLAGS_FILE, [
  [del(`  "${FLAG}": false`), add(`  "${FLAG}": true`)],
]);

const FLIP_TWO = file(FLAGS_FILE, [
  [del(`  "${FLAG}": false`), add(`  "${FLAG}": true`)],
  [del(`  "${OTHER}": false`), add(`  "${OTHER}": true`)],
]);

describe("hintsFor feature-flagged accepts an app flag that a diff adds off in one overlay flags file", () => {
  it("accepts an app flag added off in the nonprod flags file", () => {
    expect(hintsFor("feature-flagged", [ADD_OFF], DECLARED)).toMatchObject({
      flagPresentAndOff: true,
      flags: [{ flag: OTHER, environment: "nonprod", value: false }],
    });
  });

  it("accepts a diff that reads an app flag declared off in its flags file", () => {
    expect(
      hintsFor("feature-flagged", [readsFlag(FLAG)], DECLARED),
    ).toMatchObject({ flagPresentAndOff: true, existingFlags: [FLAG] });
  });
});

describe("hintsFor feature-flagged accepts a flip of one declared flag in one overlay only with its activation entry", () => {
  it("accepts a flip of a declared app flag that adds its activation entry", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [FLIP_ON, records([FLAG, "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: true });
  });

  it("refuses the same flip when the diff adds no activation entry", () => {
    expect(
      hintsFor("feature-flagged", [FLIP_ON, records()], DECLARED),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("refuses the flip when its activation entry names another environment", () => {
    expect(
      hintsFor("feature-flagged", [FLIP_ON, records([FLAG, "vps"])], DECLARED),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("refuses a flip of two declared flags, even when both have entries", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [FLIP_TWO, records([FLAG, "nonprod"], [OTHER, "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("accepts a flip of a declared catalog flag that adds its activation entry", () => {
    const catalog = file(OVERLAY_FILE, [
      [
        ctx('  "features": {'),
        del(`    "${CATALOG}": false,`),
        add(`    "${CATALOG}": true,`),
        ctx("  }"),
      ],
    ]);
    expect(
      hintsFor(
        "feature-flagged",
        [catalog, records([CATALOG, "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: true });
  });
});

describe("hintsFor feature-flagged refuses an app flag that no file declares, and names the file the tool looked in", () => {
  it("lists each flags file the tool looked in for the undeclared app flag", () => {
    expect(
      hintsFor("feature-flagged", [readsFlag(MISSING)], DECLARED),
    ).toMatchObject({
      flagPresentAndOff: false,
      undeclaredAppFlags: [
        {
          flag: MISSING,
          paths: [
            "infra/environments/local/flags/undercurrent.json",
            FLAGS_FILE,
            "infra/environments/vps/flags/undercurrent.json",
          ],
        },
      ],
    });
  });

  it("names that flags file in the refusal the verdict prints", () => {
    const reads = readsFlag(MISSING);
    const verdict = assess(
      "feature-flagged",
      hintsFor("feature-flagged", [reads], DECLARED),
      [reads],
    );
    expect(verdict.patternMatches).toBe(false);
    expect(verdict.patternMismatch).toContain(FLAGS_FILE);
    expect(verdict.patternMismatch).toContain(MISSING);
  });

  it("adds no undeclared app flag to a diff that reads only a declared one", () => {
    expect(
      hintsFor("feature-flagged", [readsFlag(FLAG)], DECLARED),
    ).not.toHaveProperty("undeclaredAppFlags");
  });
});
