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

const prodAppFlagTurnOff = file(PROD_FLAGS, [
  [del(json({ [FLAG]: true })), add(json({ [FLAG]: false }))],
]);

const prodAppFlagUnreadable = file(PROD_FLAGS, [
  [del(json({ [FLAG]: false })), add(`{"flags":{"${FLAG}":"yes"}}`)],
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
    expect(reason).toContain("prod");
    expect(reason).toContain("ask owner-main");
    expect(reason).not.toContain("declare activation");
  });

  it("refuses an app flag turn-on in production even with an activation entry, and links the open question", () => {
    const reason =
      judged([prodAppFlagTurnOn, records([FLAG, "prod"])]).patternMismatch ??
      "";
    expect(reason).toContain("https://github.com/corekraft/kore/issues/8895");
  });
});

describe("assess feature-flagged lets a turn-off in production pass", () => {
  it("passes an app flag turned off in the production environment", () => {
    expect(judged([prodAppFlagTurnOff])).toMatchObject({
      patternMatches: true,
    });
  });
});

describe("assess feature-flagged refuses an app flag file the check cannot read", () => {
  it("refuses a production app flag file whose value is not a boolean", () => {
    expect(judged([prodAppFlagUnreadable])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining("cannot read"),
    });
  });

  it("names the open question for an unreadable production app flag file", () => {
    const reason = judged([prodAppFlagUnreadable]).patternMismatch ?? "";
    expect(reason).toContain("ask owner-main");
    expect(reason).toContain("https://github.com/corekraft/kore/issues/8895");
  });
});
