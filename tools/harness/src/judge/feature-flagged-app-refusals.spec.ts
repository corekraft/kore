import { describe, expect, it, vi } from "vitest";
import { readAppFlags } from "./app-flag-declarations.js";
import { featureGatesOf } from "./feature-gates.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { overlayEditGatesOf } from "./overlay-edit-sources.js";
import { overlayLayersOn } from "./overlay-layers-flag.js";
import { NO_GATE_TEXTS } from "./upstream-gate.js";
import { add, del, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));
vi.mock("./app-flag-declarations.js");
vi.mock("./overlay-edit-sources.js");
vi.mock("./overlay-layers-flag.js");

const FLAG = "undercurrent.cockpit-product-card";
const NEW = "undercurrent.cockpit-ledger";
const REASON = "undercurrent's flags.yaml does not declare it";

const OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: { [FLAG]: false } },
  { environment: "prod", features: {} },
];

const flagFile = (
  flag: string,
  from: boolean,
  to: boolean,
  environment = "nonprod",
) =>
  file(`infra/environments/${environment}/flags/undercurrent.json`, [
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

const LOCAL_OFF: BaseOverlay[] = [
  { environment: "local", features: { [FLAG]: false } },
  ...OVERLAYS.slice(1),
];

const localTurnOn = flagFile(FLAG, false, true, "local");

const judgedByTheGate = async (
  files: ReturnType<typeof flagFile>[],
  ruleOn: boolean,
) => {
  vi.mocked(overlayLayersOn).mockReturnValue(ruleOn);
  vi.mocked(overlayEditGatesOf).mockResolvedValue({});
  vi.mocked(readAppFlags).mockImplementation(async (read) => ({
    off: [],
    refused: read.files
      .filter((f) => f.path.includes("/flags/"))
      .map(() => ({ flag: FLAG, environment: "local", reason: REASON })),
  }));
  const view = { baseSha: "base", headSha: "head" };
  const gates = await featureGatesOf(LOCAL_OFF, vi.fn(), "r", view, files);
  const hints = hintsFor("feature-flagged", files, LOCAL_OFF, [], {
    ...NO_GATE_TEXTS,
    ...gates,
  });
  return assess("feature-flagged", hints, files);
};

describe("assess feature-flagged gives a turn-on in local the same verdict while judge-app-flag-refusals is on", () => {
  it.each([
    ["passes", "its entry", [localTurnOn, entry(FLAG, "local")], true],
    ["still refuses", "no entry", [localTurnOn], false],
  ])("%s a turn-on in local with %s", async (_, __, files, passes) => {
    const off = await judgedByTheGate(files, false);
    const on = await judgedByTheGate(files, true);
    expect(on).toEqual(off);
    expect(on.patternMatches).toBe(passes);
  });
});

const PRODUCTION_FLAGS = "infra/environments/prod/flags/undercurrent.json";
const PRODUCTION_REFUSED = `${FLAG} in prod is refused: ${REASON}`;

const PRODUCTION_OVERLAYS: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: { [FLAG]: false } },
  { environment: "prod", features: {}, production: true },
];

describe("assess feature-flagged gives the app flag refusal as the reason when a production app flag file is also unreadable", () => {
  it("holds both hints and refuses with the app flag refusal text", () => {
    const unreadable = file(PRODUCTION_FLAGS, [
      [
        del(JSON.stringify({ flags: { [FLAG]: false } })),
        add(`{"flags":{"${FLAG}":"yes"}}`),
      ],
    ]);
    const hints = hintsFor(
      "feature-flagged",
      [unreadable],
      PRODUCTION_OVERLAYS,
      [],
      { ...NO_GATE_TEXTS, appFlagRefusal: PRODUCTION_REFUSED },
    );
    expect(hints).toMatchObject({
      appFlagRefusal: PRODUCTION_REFUSED,
      unreadableAppFlagFiles: [PRODUCTION_FLAGS],
    });
    expect(assess("feature-flagged", hints, [unreadable])).toMatchObject({
      patternMatches: false,
      patternMismatch: `feature-flagged, but ${PRODUCTION_REFUSED}`,
    });
  });
});
