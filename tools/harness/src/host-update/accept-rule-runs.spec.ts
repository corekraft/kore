import { describe, expect, it } from "vitest";
import { JUDGE_APP } from "./allowlist.js";
import type { CheckRunFact } from "./accept-rule.js";
import {
  CHECK,
  NIGHTLY,
  RELEASE,
  commit,
  green,
  judge,
  reasonsOf,
  run,
} from "./accept-rule-support.js";

const withRuns = (runs: CheckRunFact[]) => commit("a", { runs });
const without = (job: string) => green("a").filter((one) => one.job !== job);

describe("judgeRange, the provenance of an apply commit", () => {
  it.each([
    ["was pushed directly", []],
    [
      "was merged into a branch other than main",
      [{ base: "release", mergeCommitSha: "a", mergedBy: JUDGE_APP }],
    ],
    [
      "is not the merge commit of its pull request",
      [{ base: "main", mergeCommitSha: "other", mergedBy: JUDGE_APP }],
    ],
  ])("holds an apply commit that %s", (_case, pullRequests) => {
    expect(reasonsOf(commit("a", { pullRequests }))).toContain("direct push");
  });

  it("holds an apply commit that another account merged, not the judge", () => {
    const pullRequests = [
      { base: "main", mergeCommitSha: "a", mergedBy: "someone" },
    ];
    expect(reasonsOf(commit("a", { pullRequests }))).toContain(
      "merged by someone, not the judge",
    );
  });

  it.each([
    ["another account", "someone"],
    ["nobody", undefined],
  ])(
    "holds when a second pull request that claims the commit was merged by %s",
    (_who, mergedBy) => {
      const pullRequests = [
        { base: "main", mergeCommitSha: "a", mergedBy: JUDGE_APP },
        { base: "main", mergeCommitSha: "a", mergedBy },
      ];
      expect(reasonsOf(commit("a", { pullRequests }))).toContain(
        "not the judge",
      );
    },
  );
});

describe("judgeRange, the check runs of an apply commit", () => {
  it.each([
    ["check", CHECK],
    ["scan", CHECK],
    ["integration", RELEASE],
  ])("holds when the run of job %s of %s is missing", (job, workflow) => {
    expect(reasonsOf(withRuns(without(job)))).toContain(
      `has no run of job ${job} of ${workflow}`,
    );
  });

  it.each<[string, Partial<CheckRunFact>]>([
    ["comes from a nightly run", { workflow: NIGHTLY, event: "schedule" }],
    ["comes from another workflow", { workflow: NIGHTLY }],
    ["has no known workflow", { workflow: undefined }],
    ["comes from another app", { app: "some-app" }],
    ["has no app", { app: undefined }],
    ["was dispatched by hand", { event: "workflow_dispatch" }],
    ["ran for a pull request", { event: "pull_request" }],
    ["ran for another branch", { branch: "release" }],
    ["ran on another commit", { sha: "b" }],
  ])(
    "does not let a success stand in for the release integration run when it %s",
    (_case, overrides) => {
      const runs = [
        ...without("integration"),
        run("a", "integration", overrides),
      ];
      expect(reasonsOf(withRuns(runs))).toContain(
        `has no run of job integration of ${RELEASE}`,
      );
    },
  );
});

describe("judgeRange, a check run that is not a success", () => {
  it.each([
    ["failure", "check"],
    ["pending", "scan"],
    ["skipped", "integration"],
    ["cancelled", "check"],
    ["neutral", "scan"],
  ])("holds when a required run is %s", (conclusion, job) => {
    const runs = [...without(job), run("a", job, { conclusion })];
    expect(reasonsOf(withRuns(runs))).toContain(`check run ${job} from `);
    expect(reasonsOf(withRuns(runs))).toContain(`is ${conclusion}`);
  });

  it.each<[string, Partial<CheckRunFact>]>([
    ["a nightly run", { workflow: NIGHTLY, event: "schedule" }],
    ["another app", { app: "some-app", workflow: undefined }],
    ["an earlier attempt of the required run", {}],
  ])(
    "holds when a run with a required name from %s failed, beside the green one",
    (_source, overrides) => {
      const runs = [
        ...green("a"),
        run("a", "integration", { ...overrides, conclusion: "failure" }),
      ];
      expect(reasonsOf(withRuns(runs))).toContain("is failure, not success");
    },
  );

  it("ignores a failed run of a name it does not require", () => {
    const runs = [...green("a"), run("a", "fast", { conclusion: "failure" })];
    expect(judge([withRuns(runs)]).accepted).toBe(true);
  });

  it("clears a hold for a pending check once the same run is green", () => {
    const pending = [
      ...without("scan"),
      run("a", "scan", { conclusion: "pending" }),
    ];
    expect(judge([withRuns(pending)]).accepted).toBe(false);
    expect(judge([withRuns(green("a"))]).accepted).toBe(true);
  });

  it("holds an apply commit for each read that came back partial", () => {
    const judged = commit("a", {
      unread: ["GitHub lists 100 of 101 check runs"],
    });
    expect(reasonsOf(judged)).toContain("GitHub lists 100 of 101 check runs");
  });

  it("names every reason a judged commit fails, not only the first", () => {
    const reasons = reasonsOf(
      commit("a", {
        pullRequests: [],
        runs: [run("a", "check", { conclusion: "failure" })],
      }),
    );
    expect(reasons).toContain("direct push");
    expect(reasons).toContain("is failure");
    expect(reasons).toContain("has no run of job scan");
    expect(reasons).toContain("has no run of job integration");
  });
});
