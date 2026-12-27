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

describe("the judge checklist for a change with a service flag key check", () => {
  it("lists the service-flag-key item as a finding when its check fails", () => {
    const out = applyChecklist(
      report({
        ...WITHOUT_SCAN,
        serviceFlagKey: { result: "fail", detail: "x" },
      }),
      ENFORCE,
    );
    expect(out.checklist?.find((i) => i.item === "service-flag-key")).toEqual({
      item: "service-flag-key",
      rule: "judge-service-flag-key",
      mode: "enforce",
      result: "fail",
      detail: "x",
    });
  });

  it("lists no service-flag-key item when no service flag key check was gathered", () => {
    const out = applyChecklist(report(WITHOUT_SCAN), ENFORCE);
    expect(out.checklist?.map((i) => i.item)).not.toContain("service-flag-key");
  });

  it("lists no finding when the service-flag-key check passes", () => {
    const out = applyChecklist(
      report({ ...WITHOUT_SCAN, serviceFlagKey: { result: "pass" } }),
      ENFORCE,
    );
    expect(out.audited).toEqual([]);
    expect(out.ok).toBe(true);
  });
});
