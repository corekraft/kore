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
const REASON = "undercurrent's flags.yaml does not declare it";
const NONPROD_FLAGS = "infra/environments/nonprod/flags/undercurrent.json";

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

const refusal = {
  flag: FLAG,
  environment: "nonprod",
  reason: REASON,
  form: "undeclared",
  file: NONPROD_FLAGS,
};
const REFUSED = `${FLAG} in nonprod is refused: ${REASON}`;

type Mode = "audit" | "enforce";

const assessed = (
  files: ReturnType<typeof flagFile>[],
  refusals: (typeof refusal)[] = [],
  mode: Mode = "audit",
) => {
  const gates = { ...NO_GATE_TEXTS, appFlagRefusals: refusals };
  const hints = {
    ...hintsFor("feature-flagged", files, OVERLAYS, [], gates),
    appFlagMode: mode,
  };
  return assess("feature-flagged", hints, files);
};

describe("assess feature-flagged in audit leaves the verdict as it is and lists each refusal as an audit item", () => {
  it.each([
    ["a turn-on with its entry", turnOn],
    ["a turn-on with no entry", [flagFile(FLAG, false, true)]],
    ["a turn-off", [flagFile(FLAG, true, false)]],
  ])("gives %s the verdict it has without the refusal", (_, files) => {
    const without = assessed(files);
    const audited = assessed(files, [refusal]);
    expect(audited.patternMatches).toBe(without.patternMatches);
    expect(audited.patternMismatch).toBe(without.patternMismatch);
    expect(audited.appFlagAudits).toEqual([
      {
        item: "judge-app-flag-refusals/undeclared",
        file: NONPROD_FLAGS,
        detail: REFUSED,
      },
    ]);
  });
});

describe("assess feature-flagged in enforce refuses a turn-on that the reading refuses, and says why", () => {
  it("refuses a turn-on with its entry, with the refusal as the reason", () => {
    expect(assessed(turnOn, [refusal], "enforce")).toMatchObject({
      patternMatches: false,
      patternMismatch: `feature-flagged, but ${REFUSED}`,
    });
  });

  it("lists no audit item for a refusal it enforces", () => {
    expect(
      assessed(turnOn, [refusal], "enforce").appFlagAudits,
    ).toBeUndefined();
  });

  it("keeps the refusal when an upstream gate would clear a mismatch in enforce mode", () => {
    const hints = {
      ...hintsFor("feature-flagged", turnOn, OVERLAYS, [], {
        ...NO_GATE_TEXTS,
        appFlagRefusals: [refusal],
      }),
      upstreamGates: [{ path: "a.ts", name: "gate", flags: [FLAG] }],
      upstreamMode: "enforce",
      appFlagMode: "enforce",
    };
    expect(assess("feature-flagged", hints, turnOn).patternMatches).toBe(false);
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
      .map(() => ({
        flag: FLAG,
        environment: "local",
        reason: REASON,
        form: "undeclared",
        file: "infra/environments/local/flags/undercurrent.json",
      })),
  }));
  const view = { baseSha: "base", headSha: "head" };
  const gates = await featureGatesOf(LOCAL_OFF, vi.fn(), "r", view, files);
  const hints = hintsFor("feature-flagged", files, LOCAL_OFF, [], {
    ...NO_GATE_TEXTS,
    ...gates,
  });
  return assess("feature-flagged", hints, files);
};

describe("assess feature-flagged gives a turn-on in local the same verdict in audit while judge-app-flag-refusals is on", () => {
  it.each([
    ["passes", "its entry", [localTurnOn, entry(FLAG, "local")], true],
    ["still refuses", "no entry", [localTurnOn], false],
  ])("%s a turn-on in local with %s", async (_, __, files, passes) => {
    const off = await judgedByTheGate(files, false);
    const on = await judgedByTheGate(files, true);
    expect(on.patternMatches).toBe(off.patternMatches);
    expect(on.patternMismatch).toBe(off.patternMismatch);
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

describe("assess feature-flagged keeps main's reason when a production app flag file is also unreadable", () => {
  const unreadable = file(PRODUCTION_FLAGS, [
    [
      del(JSON.stringify({ flags: { [FLAG]: false } })),
      add(`{"flags":{"${FLAG}":"yes"}}`),
    ],
  ]);
  const hintsWith = (mode: Mode) => ({
    ...hintsFor("feature-flagged", [unreadable], PRODUCTION_OVERLAYS, [], {
      ...NO_GATE_TEXTS,
      appFlagRefusals: [
        {
          ...refusal,
          flag: FLAG,
          environment: "prod",
          reason: REASON,
          file: PRODUCTION_FLAGS,
          form: "prodOn",
        },
      ],
    }),
    appFlagMode: mode,
  });

  it("names main's reason alone in audit, and lists the refusal as an audit item", () => {
    const hints = hintsWith("audit");
    expect(hints).toMatchObject({
      unreadableAppFlagFiles: [PRODUCTION_FLAGS],
    });
    const verdict = assess("feature-flagged", hints, [unreadable]);
    expect(verdict.patternMismatch).toContain(
      `cannot read the value of a flag in ${PRODUCTION_FLAGS}`,
    );
    expect(verdict.patternMismatch).not.toContain(PRODUCTION_REFUSED);
    expect(verdict.appFlagAudits).toHaveLength(1);
  });

  it("names both reasons in enforce", () => {
    expect(
      assess("feature-flagged", hintsWith("enforce"), [unreadable]),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(PRODUCTION_REFUSED) as string,
    });
  });
});
