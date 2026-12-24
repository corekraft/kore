import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { add, ctx, del, file, type Line } from "./tooling.fixtures.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "gateway";
const OTHER = "registry-tailnet-forward";
const OVERLAY = "infra/environments/nonprod/environment.yaml";
const ACTIVATIONS = "infra/activations.yaml";

const DECLARED: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: { [FLAG]: false, [OTHER]: false } },
  { environment: "vps", features: {} },
];

const flip = (flag: string): ChangedFile =>
  file(OVERLAY, [
    [
      ctx('  "features": {'),
      del(`    "${flag}": false,`),
      add(`    "${flag}": true,`),
      ctx("  }"),
    ],
  ]);

const records = (...entries: [string, string][]): ChangedFile =>
  file(
    ACTIVATIONS,
    entries.map(([flag, environment]): Line[] => [
      add(`    "flag": "${flag}",`),
      add(`    "environment": "${environment}",`),
    ]),
  );

describe("hintsFor feature-flagged accepts a flip of one declared flag in one overlay only with its activation entry", () => {
  it("accepts a flip of a declared flag that adds its activation entry", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [flip(FLAG), records([FLAG, "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: true });
  });

  it("refuses the same flip when the diff adds no activation entry", () => {
    expect(
      hintsFor("feature-flagged", [flip(FLAG), records()], DECLARED),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("refuses the flip when its activation entry names another environment", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [flip(FLAG), records([FLAG, "vps"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("refuses a flip of two declared flags, even when both have entries", () => {
    const both = file(OVERLAY, [
      [
        ctx('  "features": {'),
        del(`    "${FLAG}": false,`),
        add(`    "${FLAG}": true,`),
        del(`    "${OTHER}": false,`),
        add(`    "${OTHER}": true,`),
        ctx("  }"),
      ],
    ]);
    expect(
      hintsFor(
        "feature-flagged",
        [both, records([FLAG, "nonprod"], [OTHER, "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });

  it("refuses a flip of a flag the base does not declare off in that overlay", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [flip("undeclared-flag"), records(["undeclared-flag", "nonprod"])],
        DECLARED,
      ),
    ).toMatchObject({ flagPresentAndOff: false });
  });
});

describe("hintsFor feature-flagged refuses a turn-on in an environment whose overlay is production", () => {
  const PRODUCTION = "infra/environments/prod/environment.yaml";
  const WITH_PROD: BaseOverlay[] = [
    ...DECLARED,
    { environment: "prod", features: { [FLAG]: false }, production: true },
  ];
  const prodFlip = file(PRODUCTION, [
    [
      ctx('  "features": {'),
      del(`    "${FLAG}": false,`),
      add(`    "${FLAG}": true,`),
      ctx("  }"),
    ],
  ]);

  it("refuses the turn-on even when the diff adds its activation entry", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [prodFlip, records([FLAG, "prod"])],
        WITH_PROD,
      ),
    ).toMatchObject({
      flagPresentAndOff: false,
      productionTurnOns: [{ flag: FLAG, environment: "prod" }],
    });
  });

  it("still accepts the same turn-on in a nonproduction environment", () => {
    expect(
      hintsFor(
        "feature-flagged",
        [flip(FLAG), records([FLAG, "nonprod"])],
        [...DECLARED, { environment: "prod", features: {}, production: true }],
      ),
    ).toMatchObject({ flagPresentAndOff: true });
  });
});
