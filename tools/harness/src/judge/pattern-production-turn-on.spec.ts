import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import { hintsFor, type BaseOverlay } from "./hints.js";
import { add, ctx, del, file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

const FLAG = "undercurrent.cockpit-screen";
const PLATFORM = "gateway";
const PROD_OVERLAY = "infra/environments/prod/environment.yaml";
const PROD_FLAGS = "infra/environments/prod/flags/undercurrent.json";
const OPEN = "https://github.com/corekraft/kore/issues/8895";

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

const prodAppFlagUnreadable = file(PROD_FLAGS, [
  [del(json({ [FLAG]: false })), add(`{"flags":{"${FLAG}":"yes"}}`)],
]);

const prodAppFlagAddedOn = file(PROD_FLAGS, [[add(json({ [FLAG]: true }))]]);

const contractStep = file("tools/harness/src/judge/old-path.ts", [
  [del("const first = 1;"), del("const second = 2;")],
]);

const judged = (
  pattern: "expand-contract" | "branch-by-abstraction",
  files: ChangedFile[],
  expandProven = false,
) => assess(pattern, hintsFor(pattern, files, PRODUCTION), files, expandProven);

describe.each(["expand-contract", "branch-by-abstraction"] as const)(
  "assess %s refuses a turn-on in a production environment and names the pattern",
  (pattern) => {
    it("refuses a platform flag turned on in the production overlay, and says to declare activation", () => {
      expect(judged(pattern, [prodPlatformFlip])).toMatchObject({
        patternMatches: false,
        patternMismatch: expect.stringContaining(
          `${pattern}, but the diff turns on`,
        ),
      });
      expect(judged(pattern, [prodPlatformFlip]).patternMismatch).toContain(
        "declare activation",
      );
    });

    it("refuses an app flag turned on in the production flag file, and links the open question", () => {
      const reason = judged(pattern, [prodAppFlagTurnOn]).patternMismatch ?? "";
      expect(reason).toContain(`${pattern}, but the diff turns on`);
      expect(reason).toContain("prod");
      expect(reason).toContain("ask owner-main");
      expect(reason).toContain(OPEN);
    });
  },
);

describe("assess expand-contract refuses a production app flag file the check cannot read", () => {
  it("refuses a non-boolean value in the production flag file, and names the pattern", () => {
    expect(judged("expand-contract", [prodAppFlagUnreadable])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        "expand-contract, but the check cannot read",
      ),
    });
  });
});

describe("assess expand-contract refuses a flag added already on in a production flag file", () => {
  it("refuses the new flag that is on in the production flag file", () => {
    expect(judged("expand-contract", [prodAppFlagAddedOn])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        `expand-contract, but the diff turns on ${FLAG} in prod`,
      ),
    });
  });
});

describe("assess expand-contract refuses a production turn-on even with its expand proof", () => {
  it("refuses an app flag turned on in production when the expand proof is given", () => {
    expect(judged("expand-contract", [prodAppFlagTurnOn], true)).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining(
        "expand-contract, but the diff turns on",
      ),
    });
  });
});

describe("assess expand-contract accepts a contract step with its expand proof and no flag change", () => {
  it("passes the removal of lines when the expand proof is given", () => {
    expect(judged("expand-contract", [contractStep], true)).toMatchObject({
      patternMatches: true,
    });
  });
});
