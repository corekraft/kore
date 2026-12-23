import { describe, expect, it, vi } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

vi.mock("./tooling.js", () => ({ isTooling: () => false }));

const FLAG = "undercurrent.cockpit-screen";
const PLATFORM = "gateway";
const PROD_OVERLAY = "infra/environments/prod/environment.yaml";
const PROD_FLAGS = "infra/environments/prod/flags/undercurrent.json";
const ACTIVATIONS = "infra/activations.yaml";

const PRODUCTION: BaseOverlay[] = [
  { environment: "local", features: {} },
  { environment: "nonprod", features: {} },
  {
    environment: "prod",
    features: { [PLATFORM]: false, [FLAG]: false },
    production: true,
  },
];

const json = (flags: Record<string, boolean>) => JSON.stringify({ flags });

const prodPlatformFlip = file(PROD_OVERLAY, [
  [
    ctx('  "features": {'),
    del(`    "${PLATFORM}": false,`),
    add(`    "${PLATFORM}": true,`),
    ctx("  }"),
  ],
]);

const prodAppFlagTurnOn = file(PROD_FLAGS, [
  [del(json({ [FLAG]: false })), add(json({ [FLAG]: true }))],
]);

const records = (...entries: [string, string][]): ChangedFile =>
  file(
    ACTIVATIONS,
    entries.map(([flag, environment]) => [
      add(`    "flag": "${flag}",`),
      add(`    "environment": "${environment}",`),
    ]),
  );

const judged = (files: ChangedFile[]) =>
  assess(
    "feature-flagged",
    hintsFor("feature-flagged", files, PRODUCTION),
    files,
  );

describe("assess feature-flagged refuses a turn-on in a production environment and says to declare activation", () => {
  it("refuses a platform flag turned on in the production overlay, even with its activation entry", () => {
    expect(
      judged([prodPlatformFlip, records([PLATFORM, "prod"])]),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining("declare activation"),
    });
  });

  it("refuses an app flag turned on in the production environment, and names that environment", () => {
    const reason =
      judged([prodAppFlagTurnOn, records([FLAG, "prod"])]).patternMismatch ??
      "";
    expect(reason).toContain("declare activation");
    expect(reason).toContain("prod");
  });
});
