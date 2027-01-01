import { describe, expect, it } from "vitest";
import {
  fixture,
  FORK_REPO,
  greenIntegration,
  job,
  jobs,
  OTHER_PENDING,
  OTHER_RELEASE_PR,
  passedLine,
  pendingConcluded,
  pendingPassedLine,
  pendingWaiting,
  PENDING,
  pull,
  RELEASE_BRANCH,
  RELEASE_PR,
  run,
  runList,
  timedOutWith,
  pendingAdvice,
  pullAdvice,
  wait,
} from "./release-gate-wait-support.js";

describe("the release gate wait script pending release pull requests", () => {
  it("passes as before when no merged untagged release pull request exists", () => {
    const result = wait(fixture({ pulls: [] }));

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("ignores a merged untagged pull request on another head branch and a release branch of a fork", () => {
    const otherBranch = 501;
    const forkBranch = 502;
    const result = wait(
      fixture({
        pulls: [
          pull(9790, OTHER_PENDING, {
            head: {
              ref: "feature/tidy",
              repo: { full_name: "corekraft/kore" },
            },
            integrationRuns: runList(run(otherBranch, { head: OTHER_PENDING })),
          }),
          pull(9791, PENDING, {
            head: { ref: RELEASE_BRANCH, repo: FORK_REPO },
            integrationRuns: runList(run(forkBranch, { head: PENDING })),
          }),
        ],
        extraJobs: {
          [otherBranch]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
            job("integration"),
          ),
          [forkBranch]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
            job("integration"),
          ),
        },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
  });
});

describe("the release gate wait script pending release pull requests", () => {
  it("fails naming the pending merge commit and its failed run when the pending merge commit is red while the triggering commit is green", () => {
    const result = wait(
      fixture({
        pulls: [
          pull(RELEASE_PR, PENDING, {
            integrationRuns: runList(run(301, { head: PENDING })),
            checkRuns: runList(run(302, { head: PENDING })),
          }),
        ],
        extraJobs: {
          301: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
            job("integration"),
          ),
          302: jobs(job("check")),
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
  });

  it("waits, naming the pending merge commit and its run, while the pending merge commit still runs, and never passes", () => {
    const result = wait(
      fixture({
        pulls: [
          pull(RELEASE_PR, PENDING, {
            integrationRuns: runList(run(301, { head: PENDING })),
            checkRuns: runList(run(302, { head: PENDING })),
          }),
        ],
        extraJobs: {
          301: jobs(
            job("integration-kore", "in_progress", null),
            job("integration-harness"),
            job("integration"),
          ),
          302: jobs(job("check")),
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOutWith(
        pendingWaiting(
          RELEASE_PR,
          PENDING,
          "integration.yml run 301",
          "integration-kore",
          "in_progress",
        ),
        [pendingAdvice(PENDING)],
      ),
    );
  });
});

describe("the release gate wait script pending release pull requests", () => {
  it("waits naming the pull request and the missing merge commit when its merge_commit_sha is null", () => {
    const result = wait(fixture({ pulls: [pull(RELEASE_PR, null)] }));

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOutWith(
        `release pull request #${RELEASE_PR} has no readable merge commit: merge_commit_sha is null. Rerun the release once GitHub sets it`,
        [pullAdvice(RELEASE_PR)],
      ),
    );
  });

  it("checks both pending release pull requests and fails naming the red one", () => {
    const result = wait(
      fixture({
        pulls: [
          pull(RELEASE_PR, PENDING, {
            integrationRuns: runList(run(301, { head: PENDING })),
            checkRuns: runList(run(302, { head: PENDING })),
          }),
          pull(OTHER_RELEASE_PR, OTHER_PENDING, {
            integrationRuns: runList(run(401, { head: OTHER_PENDING })),
            checkRuns: runList(run(402, { head: OTHER_PENDING })),
          }),
        ],
        extraJobs: {
          301: greenIntegration,
          302: jobs(job("check")),
          401: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
            job("integration"),
          ),
          402: jobs(job("check")),
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      pendingConcluded(
        OTHER_RELEASE_PR,
        OTHER_PENDING,
        "integration-kore",
        "failure",
        401,
      ),
    );
  });
});

describe("the release gate wait script pending release pull requests", () => {
  it("passes only when both pending release pull requests are green", () => {
    const result = wait(
      fixture({
        pulls: [
          pull(RELEASE_PR, PENDING, {
            integrationRuns: runList(run(301, { head: PENDING })),
            checkRuns: runList(run(302, { head: PENDING })),
          }),
          pull(OTHER_RELEASE_PR, OTHER_PENDING, {
            integrationRuns: runList(run(401, { head: OTHER_PENDING })),
            checkRuns: runList(run(402, { head: OTHER_PENDING })),
          }),
        ],
        extraJobs: {
          301: greenIntegration,
          302: jobs(job("check")),
          401: greenIntegration,
          402: jobs(job("check")),
        },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(
      passedLine +
        pendingPassedLine(RELEASE_PR, PENDING) +
        pendingPassedLine(OTHER_RELEASE_PR, OTHER_PENDING),
    );
    expect(result.stderr).toBe("");
  });
});
