import { describe, expect, it } from "vitest";
import { applyChecklist, type ItemModes } from "./checklist.js";
import type { Checks } from "./checks.js";
import type { Report } from "./precheck.js";

const MODES: ItemModes = {
  ci: "enforce",
  scan: "enforce",
  coverage: "enforce",
  "principles-review": "enforce",
  "expand-step": "enforce",
  "pattern-match": "enforce",
  "production-turn-on": "audit",
  "proof-run": "audit",
  "activation-entry": "audit",
  "guardrail-activation": "enforce",
  "charter-review": "enforce",
  evidence: "enforce",
  "live-run": "enforce",
  "merged-result": "enforce",
  "service-flag-key": "enforce",
};
const CHECKS: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const report = (entryAudits?: string[]): Report => ({
  pr: 42,
  ok: true,
  reviewers: [],
  head: "abc1234",
  pattern: "activation",
  idea: "#1",
  declaration: { ok: true },
  checks: CHECKS,
  patternMatches: true,
  hints: { activation: { flips: [], refusals: [], entryAudits } },
});
const ITEM = (out: Report) =>
  out.checklist?.find((i) => i.item === "activation-entry");

describe("the activation-entry item", () => {
  it("is absent when every production turn-on has its entry", () => {
    const out = applyChecklist(report(), MODES, new Set());
    expect(ITEM(out)).toBeUndefined();
  });

  it("lists a production turn-on with no entry in audit and never sends the pull request back", () => {
    const detail =
      "in-cluster-ca in vps is a production overlay with no entry in infra/activations.yaml";
    const out = applyChecklist(report([detail]), MODES, new Set());
    expect(out.ok).toBe(true);
    expect(ITEM(out)).toEqual({
      item: "activation-entry",
      rule: "judge-activation-entry",
      mode: "audit",
      result: "fail",
      detail,
    });
  });
});
