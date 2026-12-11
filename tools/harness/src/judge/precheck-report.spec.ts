import { describe, expect, it } from "vitest";
import { verdictReport, withMode } from "./precheck-pattern.js";
import { invalidReport } from "./precheck-report.js";

const PATH = "tools/kore/src/cli/commands-backup-data.ts";
const UPSTREAM = {
  file: PATH,
  detail: "would pass: dataBackupCommand refuses on database-backups",
  rule: "judge-upstream-gate",
};
const VERDICT = {
  patternMatches: false,
  patternMismatch: "feature-flagged, but the diff adds no flag",
  clusterFacing: false,
  unverified: ["gating not verified"],
};

describe("verdictReport reports an upstream gate as an audit finding, never as a failure", () => {
  it("adds one audit naming the rule, the file and the detail", () => {
    expect(
      verdictReport({ ...VERDICT, upstreamAudit: UPSTREAM }, {}).audits,
    ).toStrictEqual([
      {
        item: "judge-upstream-gate",
        file: PATH,
        detail: UPSTREAM.detail,
        fix: expect.stringContaining("guardrail activate"),
      },
    ]);
  });

  it("says the loop, not the owner, moves the rule to enforce, and names both guardrail commands", () => {
    const [audit] =
      verdictReport({ ...VERDICT, upstreamAudit: UPSTREAM }, {}).audits ?? [];
    expect(audit?.fix).toContain("the loop moves the rule to enforce");
    expect(audit?.fix).toContain("guardrail request");
    expect(audit?.fix).toContain("guardrail activate");
    expect(audit?.fix).not.toContain("owner");
  });

  it("keeps the change's own audits in front of the upstream one", () => {
    const own = {
      item: "file-length",
      file: "a.ts",
      detail: "long",
      fix: "split",
    };
    expect(
      verdictReport(
        { ...VERDICT, upstreamAudit: UPSTREAM },
        { audits: [own] },
      ).audits?.map((a) => a.item),
    ).toStrictEqual(["file-length", "judge-upstream-gate"]);
  });

  it("adds no audit when no upstream gate was reported", () => {
    expect(
      verdictReport({ ...VERDICT, upstreamAudit: undefined }, {}).audits,
    ).toBeUndefined();
  });

  it("keeps the verdict's mismatch and its fields beside the audit", () => {
    expect(
      verdictReport({ ...VERDICT, upstreamAudit: UPSTREAM }, {}),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch: VERDICT.patternMismatch,
    });
  });

  it("leaves no upstreamAudit key in the report, which carries its audit instead", () => {
    expect(
      verdictReport({ ...VERDICT, upstreamAudit: UPSTREAM }, {}),
    ).not.toHaveProperty("upstreamAudit");
  });
});

describe("withMode gives the upstream mode to feature-flagged hints only", () => {
  it("sets the mode the guardrail row names on a feature-flagged precheck", () => {
    expect(withMode({ flags: [] }, "enforce", "feature-flagged")).toStrictEqual(
      {
        flags: [],
        upstreamMode: "enforce",
      },
    );
  });

  it("defaults to audit when no mode is given, so an omitted option blocks nothing", () => {
    expect(withMode({ flags: [] }, undefined, "feature-flagged")).toStrictEqual(
      {
        flags: [],
        upstreamMode: "audit",
      },
    );
  });

  it("leaves the hints of every other pattern as they are", () => {
    const hints = { behaviouralPaths: [] };
    expect(withMode(hints, "enforce", "no-behaviour-change")).toBe(hints);
  });
});

describe("invalidReport refuses a declaration with its reason and a copy of the reviewers", () => {
  it("returns a report that is not ok, with the declaration reason and a copy of the reviewers", () => {
    const reviewers = ["junners"];
    expect(
      invalidReport(42, reviewers, "The PR declares no safety pattern."),
    ).toEqual({
      pr: 42,
      ok: false,
      reviewers: ["junners"],
      pattern: undefined,
      idea: undefined,
      declaration: { ok: false, reason: "The PR declares no safety pattern." },
    });
    expect(invalidReport(42, reviewers, "r").reviewers).not.toBe(reviewers);
  });
});
