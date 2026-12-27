import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { applyChecklist, type ItemModes } from "./checklist.js";
import type { AuditFinding, Checks } from "./checks.js";
import type { Report } from "./precheck.js";

vi.mock("../guardrail/index.js");

const ENFORCE: ItemModes = {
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
const AUDIT: ItemModes = { ...ENFORCE, evidence: "audit" };
const CHECKS: Checks = {
  ci: { result: "pass" },
  scan: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const MISSING: AuditFinding = {
  item: "evidence-missing",
  file: "kore/evidence status",
  detail: "no kore/evidence status on head abc1234",
  fix: "run harness pr evidence 42",
};
const PROFILE: AuditFinding = {
  item: "evidence-profile",
  file: "PR body",
  detail: "the code profile needs a Diagram part",
  fix: "pass --diagram <file>",
};
const report = (over: Partial<Report> = {}): Report => ({
  pr: 42,
  ok: true,
  head: "abc1234",
  reviewers: [],
  pattern: "no-behaviour-change",
  idea: undefined,
  declaration: { ok: true },
  checks: CHECKS,
  patternMatches: true,
  ...over,
});
const evidenceOf = (out: Report) =>
  out.checklist?.find((i) => i.item === "evidence");

describe("the judge-evidence item", () => {
  it("passes when the evidence was read and nothing was found", () => {
    const out = applyChecklist(report({ evidence: [] }), AUDIT);
    expect(evidenceOf(out)).toEqual({
      item: "evidence",
      rule: "judge-evidence",
      mode: "audit",
      result: "pass",
    });
    expect(out.audited).toEqual([]);
  });

  it("would refuse in audit, naming every finding, and leaves the verdict ready", () => {
    const out = applyChecklist(report({ evidence: [MISSING, PROFILE] }), AUDIT);
    expect(out.ok).toBe(true);
    expect(out.audited).toEqual([
      {
        item: "evidence",
        rule: "judge-evidence",
        mode: "audit",
        result: "fail",
        detail:
          "evidence-missing: no kore/evidence status on head abc1234; evidence-profile: the code profile needs a Diagram part",
      },
    ]);
  });

  it("gives the same verdict in audit as a report whose evidence was never read", () => {
    const without = applyChecklist(report(), AUDIT);
    const withMissing = applyChecklist(report({ evidence: [MISSING] }), AUDIT);
    expect(withMissing.ok).toBe(without.ok);
  });

  it("leaves a report that is not ready not ready, and never makes one ready", () => {
    const failing = report({
      checks: { ...CHECKS, ci: { result: "fail" } },
      evidence: [MISSING],
    });
    expect(applyChecklist(failing, AUDIT).ok).toBe(false);
  });

  it("sends the change back once a person turns the item to enforce", () => {
    expect(applyChecklist(report({ evidence: [MISSING] }), ENFORCE).ok).toBe(
      false,
    );
  });

  it("is left out when the evidence was not read, such as for a PR whose declaration stopped the precheck", () => {
    expect(evidenceOf(applyChecklist(report(), AUDIT))).toBeUndefined();
  });
});

describe("the judge-service-flag-key row in the real guardrail inventory", () => {
  it("holds one checklist row that starts in audit and is owned by the checklist", () => {
    const inventory = JSON.parse(
      readFileSync(
        new URL("../../../../.claude/guardrails.yaml", import.meta.url),
        "utf8",
      ),
    ) as {
      guardrails: { rule: string; kind: string; mode: string; owner: string }[];
    };
    const rows = inventory.guardrails.filter(
      (g) => g.rule === "judge-service-flag-key",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: "checklist",
      mode: "audit",
      owner: "tools/harness/src/judge/checklist.ts",
    });
  });
});
