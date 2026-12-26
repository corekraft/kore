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
const report = (runAudits?: string[]): Report => ({
  pr: 42,
  ok: true,
  reviewers: [],
  head: "abc1234",
  pattern: "activation",
  idea: "#1",
  declaration: { ok: true },
  checks: CHECKS,
  patternMatches: true,
  hints: {
    activation: { flips: [], refusals: [], runAudits },
  },
});
const ITEM = (out: Report) =>
  out.checklist?.find((i) => i.item === "proof-run");

describe("the proof-run item", () => {
  it("is absent when no flip's proof shares a run that failed", () => {
    const out = applyChecklist(report(), MODES, new Set());
    expect(ITEM(out)).toBeUndefined();
    expect(out.ok).toBe(true);
  });

  it("lists a proof that shares a run that failed, in audit, and never sends the pull request back", () => {
    const detail =
      "in-cluster-ca in vps: the judge accepts the confirmed outcome 0101, but the run gate refuses it: shared run run-7 failed";
    const out = applyChecklist(report([detail]), MODES, new Set());
    expect(out.ok).toBe(true);
    expect(ITEM(out)).toEqual({
      item: "proof-run",
      rule: "judge-proof-run",
      mode: "audit",
      result: "fail",
      detail,
    });
  });
});
