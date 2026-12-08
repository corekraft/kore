import { expect, it, vi } from "vitest";
import { summary } from "./precheck-summary.js";
import type { Report } from "./precheck.js";

vi.mock("./checks.js");
vi.mock("./declaration.js");
vi.mock("./diff.js");
vi.mock("./hints.js");
vi.mock("./manifest-source.js");
vi.mock("./pr-read.js");
vi.mock("./verdict.js");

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
