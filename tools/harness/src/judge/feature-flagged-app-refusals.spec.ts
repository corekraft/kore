import { describe, expect, it, vi } from "vitest";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { NO_GATE_TEXTS } from "./upstream-gate.js";
import { add, del, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "undercurrent.cockpit-product-card";
const NEW = "undercurrent.cockpit-ledger";
const REASON = "undercurrent's flags.yaml does not declare it";

const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: { [FLAG]: false } },
  { environment: "prod", features: {} },
];

const flagFile = (flag: string, from: boolean, to: boolean) =>
  file("infra/environments/nonprod/flags/undercurrent.json", [
    [
      del(JSON.stringify({ flags: { [flag]: from } })),
      add(JSON.stringify({ flags: { [flag]: to } })),
    ],
  ]);

const entry = (flag: string, environment: string) =>
  file("infra/activations.yaml", [
    [
      add(`      "flag": "${flag}",`),
      add(`      "environment": "${environment}",`),
    ],
  ]);

const turnOn = [flagFile(FLAG, false, true), entry(FLAG, "nonprod")];

const assessed = (
  files: ReturnType<typeof flagFile>[],
  appFlagRefusal?: string,
) => {
  const gates = { ...NO_GATE_TEXTS, appFlagRefusal };
  return assess(
    "feature-flagged",
    hintsFor("feature-flagged", files, OVERLAYS, [], gates),
    files,
  );
};

const refused = `${FLAG} in nonprod is refused: ${REASON}`;

describe("assess feature-flagged only refuses more when the app flag reading refuses a turn-on", () => {
  it.each([
    ["a turn-on with its entry", turnOn, true],
    ["a turn-on with no entry", [flagFile(FLAG, false, true)], false],
    [
      "a turn-on with an entry for another environment",
      [flagFile(FLAG, false, true), entry(FLAG, "prod")],
      false,
    ],
    [
      "a turn-on of a flag the file does not hold",
      [flagFile(NEW, false, true), entry(NEW, "nonprod")],
      false,
    ],
    ["a turn-off", [flagFile(FLAG, true, false)], true],
  ])(
    "passes %s with a refusal only if it passes without one",
    (_, files, passes) => {
      expect(assessed(files).patternMatches).toBe(passes);
      expect(assessed(files, refused).patternMatches && !passes).toBe(false);
    },
  );

  it("keeps the refusal when an upstream gate would clear a mismatch in enforce mode", () => {
    const hints = {
      upstreamGates: [{ path: "a.ts", name: "gate", flags: [FLAG] }],
      upstreamMode: "enforce",
      appFlagRefusal: refused,
    };
    expect(assess("feature-flagged", hints, turnOn).patternMatches).toBe(false);
  });

  it("refuses a turn-on with its entry that the reading refuses, and says why", () => {
    expect(assessed(turnOn, refused)).toMatchObject({
      patternMatches: false,
      patternMismatch: `feature-flagged, but ${refused}`,
    });
  });
});
