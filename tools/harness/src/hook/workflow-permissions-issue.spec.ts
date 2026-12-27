import { describe, expect, it } from "vitest";
import { issueJobProblems } from "./workflow-permissions-issue.js";
import { ISSUE_GATE } from "./workflow-permissions-support.js";

const GOOD = {
  needs: ["integration", "live"],
  if: ISSUE_GATE,
  permissions: { issues: "write", actions: "read", contents: "read" },
};

describe("issueJobProblems: the failure-issue job of nightly.yml", () => {
  it("accepts the job with exact permissions, its needs and its gate", () => {
    expect(issueJobProblems("nightly.yml", "failure-issue", GOOD)).toEqual([]);
  });

  it("accepts needs written as a flow list of the integration and live jobs, in either order", () => {
    const job = { ...GOOD, needs: "[live, integration]" };
    expect(issueJobProblems("nightly.yml", "failure-issue", job)).toEqual([]);
  });

  it("leaves another job of nightly.yml to the general rules", () => {
    expect(issueJobProblems("nightly.yml", "report", GOOD)).toBeUndefined();
  });

  it("leaves the same job name in another file to the general rules", () => {
    expect(
      issueJobProblems("other.yml", "failure-issue", GOOD),
    ).toBeUndefined();
  });

  it("refuses a scope beyond its exact permissions, naming what to drop", () => {
    const job = {
      ...GOOD,
      permissions: { ...GOOD.permissions, packages: "write" },
    };
    expect(issueJobProblems("nightly.yml", "failure-issue", job)).toEqual([
      "nightly.yml: job failure-issue requests issues: write, actions: read, contents: read, packages: write; it must request exactly issues: write, actions: read, contents: read, so drop the rest",
    ]);
  });

  it("refuses a needs that leaves out the live job, naming the line to add", () => {
    const job = { ...GOOD, needs: "integration" };
    expect(issueJobProblems("nightly.yml", "failure-issue", job)).toEqual([
      "nightly.yml: job failure-issue must wait for the integration and live jobs; add `needs: [integration, live]`",
    ]);
  });

  it("refuses a missing needs and a missing gate, naming the line to add", () => {
    const job = { permissions: GOOD.permissions };
    expect(issueJobProblems("nightly.yml", "failure-issue", job)).toEqual([
      "nightly.yml: job failure-issue must wait for the integration and live jobs; add `needs: [integration, live]`",
      `nightly.yml: job failure-issue must run on the scheduled main run, after a failure or success; add \`if: ${ISSUE_GATE}\``,
    ]);
  });
});
