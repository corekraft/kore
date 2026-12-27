import { describe, expect, it, vi } from "vitest";
import { modeOf } from "../guardrail/index.js";
import { applyChecklist, modesFrom, type ItemModes } from "./checklist.js";
import type { Report } from "./precheck.js";

vi.mock("../guardrail/index.js", () => ({ modeOf: vi.fn() }));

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
  evidence: "enforce",
  "charter-review": "enforce",
  "live-run": "enforce",
  "merged-result": "enforce",
  "service-flag-key": "enforce",
};

const report: Report = {
  pr: 42,
  ok: true,
  reviewers: [],
  pattern: "feature-flagged",
  idea: undefined,
  declaration: { ok: true },
  checks: {
    ci: { result: "pass" },
    scan: { result: "pass" },
    coverage: { result: "pass" },
    principlesReview: { result: "pass" },
  },
  patternMatches: true,
  charter: { result: "fail", detail: "protected" },
};

describe("the charter-review item", () => {
  it("lists a failing review as audited and keeps the report ready in audit", () => {
    const out = applyChecklist(report, {
      ...ENFORCE,
      "charter-review": "audit",
    });

    expect(out.ok).toBe(true);
    expect(out.audited).toEqual([
      {
        item: "charter-review",
        rule: "judge-charter-review",
        mode: "audit",
        result: "fail",
        detail: "protected",
      },
    ]);
  });

  it("makes the report not ready once the item is enforced", () => {
    expect(applyChecklist(report, ENFORCE).ok).toBe(false);
  });

  it("is left out while the guard did not run", () => {
    const { charter: _charter, ...unguarded } = report;

    const out = applyChecklist(unguarded, ENFORCE);

    expect(out.checklist?.map((i) => i.item)).not.toContain("charter-review");
  });

  it("is read in audit from an inventory that does not list it", () => {
    vi.mocked(modeOf).mockReturnValue("enforce");

    const modes = modesFrom({ guardrails: [] });

    expect(modes["charter-review"]).toBe("audit");
  });
});
