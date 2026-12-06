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

const GATE_BOUNDARIES = [
  [
    "docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md",
    true,
  ],
  ["docs/decisions/0222-the-owner-keeps-only-money.md", true],
  ["docs/domains/factory/decisions/0222-a-nested-owner-decision.md", true],
  ["docs/decisions/0214-the-adr-before-the-charter.md", false],
  ["docs/decisions/0216-the-adr-after-the-charter.md", false],
  ["docs/decisions/0215/notes.md", false],
  ["docs/decisions/0215-notes.txt", false],
  ["tools/harness/src/decision/reserved.ts", true],
  ["tools/harness/src/decision/hard-limits.ts", true],
  ["tools/harness/src/decision/reserved.spec.ts", false],
  ["tools/harness/src/judge/charter.ts", true],
  ["tools/harness/src/judge/charter-flag.ts", true],
  ["tools/harness/src/judge/charter-gather.ts", true],
  ["tools/harness/src/judge/charter-flag.spec.ts", false],
  ["tools/harness/src/judge/charter-paths.ts", false],
  ["tools/harness/src/judge/xcharter.ts", false],
] as const;

describe("CHARTER_PATHS answers as the three patterns of the gate in judge/charter.ts do", () => {
  it.each(GATE_BOUNDARIES)("%s protected: %s", (path, protectedPath) => {
    expect(isCharterPath(path)).toBe(protectedPath);
  });
});

describe("CHARTER_PATHS leaves everything else with the factory", () => {
  it.each(NOT_CHARTER)("does not protect %s", (path) => {
    expect(isCharterPath(path)).toBe(false);
  });
});
