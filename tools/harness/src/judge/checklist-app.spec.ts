import { describe, expect, it, vi } from "vitest";
import { applyChecklist, type ItemModes } from "./checklist.js";
import type { Checks } from "./checks.js";
import type { Report } from "./precheck.js";

vi.mock("../guardrail/index.js");

const ENFORCE: ItemModes = {
  ci: "enforce",
  scan: "enforce",
  coverage: "enforce",
  "principles-review": "enforce",
  "expand-step": "enforce",
  "pattern-match": "enforce",
  "guardrail-activation": "enforce",
  "charter-review": "enforce",
  evidence: "enforce",
  "live-run": "enforce",
  "merged-result": "enforce",
};
const WITHOUT_SCAN: Checks = {
  ci: { result: "pass" },
  coverage: { result: "pass" },
  principlesReview: { result: "pass" },
};
const WITH_SCAN: Checks = { ...WITHOUT_SCAN, scan: { result: "pass" } };
const report = (checks: Checks): Report => ({
  pr: 42,
  ok: true,
  head: "abc1234",
  reviewers: [],
  pattern: "no-behaviour-change",
  idea: undefined,
  declaration: { ok: true },
  checks,
  patternMatches: true,
});

describe("the judge checklist for a repository with no scan job", () => {
  it("skips the scan item and gives a ready verdict when every other check passes", () => {
    const out = applyChecklist(report(WITHOUT_SCAN), ENFORCE);
    expect(out.checklist?.map((i) => i.item)).not.toContain("scan");
    expect(out.ok).toBe(true);
  });
});

describe("the judge checklist for a repository with a scan job", () => {
  it("lists the scan item with its result", () => {
    const out = applyChecklist(report(WITH_SCAN), ENFORCE);
    expect(out.checklist?.find((i) => i.item === "scan")).toEqual({
      item: "scan",
      rule: "judge-scan",
      mode: "enforce",
      result: "pass",
    });
  });

  it("refuses the verdict when the present scan check fails", () => {
    const out = applyChecklist(
      report({
        ...WITHOUT_SCAN,
        scan: { result: "fail", detail: "scan: failure" },
      }),
      ENFORCE,
    );
    expect(out.ok).toBe(false);
  });
});
