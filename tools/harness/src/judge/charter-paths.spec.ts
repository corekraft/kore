import { describe, expect, it } from "vitest";
import { CHARTER_PATHS, isCharterPath } from "./charter-paths.js";

const RULE_5_FILES = [
  "docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md",
  "docs/decisions/0222-the-owner-keeps-only-money.md",
  "tools/harness/src/decision/reserved.ts",
  "tools/harness/src/decision/hard-limits.ts",
  "tools/harness/src/judge/charter.ts",
  "tools/harness/src/judge/charter-flag.ts",
  "tools/harness/src/judge/charter-gather.ts",
];

const NOT_CHARTER = [
  "tools/harness/src/goal/scorecard.ts",
  "tools/harness/src/goal/goal-metrics.ts",
  "tools/harness/src/evaluate/goal.ts",
  "tools/harness/src/cli/evaluate-goal.ts",
  "AGENTS.md",
  "docs/decisions/0223-every-owner-decision-comes-as-a-self-contained-page-with-intent-diagrams-and-options.md",
  "docs/decisions/0224-a-change-no-pattern-fits-declares-none-with-one-reason.md",
  "docs/decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md",
  "tools/harness/src/judge/charter-paths.ts",
  "tools/harness/src/judge/charter-check.ts",
  "tools/harness/src/judge/charter-flag.spec.ts",
  "tools/harness/src/decision/reserved.spec.ts",
  "tools/harness/src/judge/reserved.ts",
  "tools/kore/src/decision/hard-limits.ts",
  "tools/harness/src/decision/reserved.ts.orig",
  "tools/harness/src/judge/charter.ts.orig",
];

describe("CHARTER_PATHS protects the files ADR 0222 rule 5 keeps with the owner", () => {
  it.each(RULE_5_FILES)("protects %s", (path) => {
    expect(isCharterPath(path)).toBe(true);
  });

  it("has exactly one pattern per protected group: the ADRs, the matchers, the gate", () => {
    expect(CHARTER_PATHS).toHaveLength(3);
  });
});

describe("CHARTER_PATHS leaves everything else with the factory", () => {
  it.each(NOT_CHARTER)("does not protect %s", (path) => {
    expect(isCharterPath(path)).toBe(false);
  });
});
