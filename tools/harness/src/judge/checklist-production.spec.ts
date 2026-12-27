import { describe, expect, it } from "vitest";
import { applyChecklist, type ItemModes } from "./checklist.js";
import type { Check, Checks } from "./checks.js";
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
const report = (productionTurnOn?: Check): Report => ({
  pr: 42,
  ok: true,
  reviewers: [],
  head: "abc1234",
  pattern: "branch-by-abstraction",
  idea: "#1",
  declaration: { ok: true },
  checks: CHECKS,
  patternMatches: true,
  hints: productionTurnOn === undefined ? {} : { productionTurnOn },
});
const ITEM = (out: Report) =>
  out.checklist?.find((i) => i.item === "production-turn-on");

describe("the production-turn-on item", () => {
  it("is absent when the diff changes no flag file", () => {
    const out = applyChecklist(report(), MODES, new Set());
    expect(ITEM(out)).toBeUndefined();
    expect(out.ok).toBe(true);
  });

  it("lists a production turn-on in audit and never sends the pull request back", () => {
    const detail =
      "branch-by-abstraction, but the diff turns on gateway in prod, and prod is a production environment: declare activation";
    const out = applyChecklist(
      report({ result: "fail", detail }),
      MODES,
      new Set(),
    );
    expect(out.ok).toBe(true);
    expect(ITEM(out)).toEqual({
      item: "production-turn-on",
      rule: "judge-production-turn-on",
      mode: "audit",
      result: "fail",
      detail,
    });
    expect(out.audited?.map((i) => i.item)).toContain("production-turn-on");
  });

  it("passes when the flag file changes and no production turn-on is named", () => {
    const out = applyChecklist(report({ result: "pass" }), MODES, new Set());
    expect(ITEM(out)).toMatchObject({ result: "pass", mode: "audit" });
    expect(out.ok).toBe(true);
  });
});
