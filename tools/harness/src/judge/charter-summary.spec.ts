import { expect, it } from "vitest";
import { summary, type Report } from "./precheck.js";

it("names why the charter review failed in the precheck summary", () => {
  const report: Report = {
    pr: 7,
    ok: false,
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
    charter: { result: "fail", detail: "reserved.ts is protected" },
  };

  expect(summary(report)).toContain(
    "charter-review: fail (reserved.ts is protected)",
  );
});
