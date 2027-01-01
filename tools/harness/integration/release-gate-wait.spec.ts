import { describe, expect, it } from "vitest";
import {
  concluded,
  fixture,
  FORK_REPO,
  job,
  jobs,
  OTHER,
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
  SHA,
  skippedJob,
  timedOut,
  wait,
} from "./release-gate-wait-support.js";

describe("the release gate wait script", () => {
  it("passes when integration-kore, integration-harness and check all succeed", () => {
    const result = wait(fixture());

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("ignores the integration summary job that the path filter can make green", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore"),
          job("integration-harness"),
          job("integration", "completed", "failure"),
        ],
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
  });

  it("fails at once and names the job when integration-kore fails", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore", "completed", "failure"),
          job("integration-harness"),
          job("integration"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      concluded("integration.yml", "integration-kore", "failure"),
    );
  });

  it("fails at once and names the skipped job when integration-harness reports skipped", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore"),
          job("integration-harness", "completed", "skipped"),
          job("integration"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      skippedJob("integration.yml", "integration-harness"),
    );
  });
});

describe("the release gate wait script time limit", () => {

  it("fails at the time limit naming a required job that still runs", () => {
    const result = wait(
      fixture({ checkJobs: [job("check", "in_progress", null)] }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(`check.yml job check is still in_progress`),
    );
  });

  it("fails at the time limit when no push run exists for either workflow", () => {
    const result = wait(
      fixture({ integrationRuns: runList(), checkRuns: runList() }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(
        `integration.yml has no push run on ${SHA}; check.yml has no push run on ${SHA}`,
      ),
    );
  });

  it("fails at the time limit naming a required job that is missing", () => {
    const result = wait(
      fixture({
        integrationJobs: [job("integration-kore"), job("integration")],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut("integration.yml job integration-harness is missing"),
    );
  });
});

describe("the release gate wait script when GitHub fails", () => {

  it("keeps waiting after one GitHub API error and passes on the next good answer", () => {

    const result = wait(
      fixture({
        faults: {
          integrationRuns: [
            { kind: "api-error", message: "HTTP 502 from GitHub" },
          ],
        },
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "30" },
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("passes when a good answer has a line on stderr", () => {
    const result = wait(
      fixture({
        faults: {
          integrationRuns: [
            { kind: "warning", message: "a hint from GitHub" },
          ],
        },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("fails at the time limit when GitHub API errors continue, naming the cause", () => {

    const result = wait(
      fixture({
        faults: {
          checkRuns: Array.from({ length: 20 }, () => ({
            kind: "api-error" as const,
            message: "HTTP 502 from GitHub",
          })),
        },
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "1", RELEASE_GATE_POLL_SECONDS: "0.3" },
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(
      /^::error::The release gate timed out after 1 seconds on commit /,
    );
    expect(result.stderr).toContain("HTTP 502 from GitHub");
  });
});

describe("the release gate wait script unreadable answers", () => {

  it("waits on a malformed JSON answer with its cause and never passes", () => {

    const result = wait(
      fixture({
        faults: {
          integrationRuns: [{ kind: "raw", body: "{not json" }],
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^::error::The release gate timed out /);
    expect(result.stderr).toContain("integration.yml");
    expect(result.stderr).toContain("not valid JSON");
  });

  it("waits on an unreadable job answer with its cause and never passes", () => {

    const result = wait(
      fixture({
        faults: {
          "jobs-101": [
            {
              kind: "raw",
              body: JSON.stringify({
                total_count: 2,
                jobs: [
                  job("integration-kore"),
                  { name: "integration-harness", status: "completed" },
                ],
              }),
            },
          ],
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toMatch(/^::error::The release gate timed out /);
    expect(result.stderr).toContain(
      "integration.yml jobs answer is unreadable",
    );
    expect(result.stderr).toContain("no conclusion");
  });
});

describe("the release gate wait script run matching", () => {

  it("ignores a run of another commit and a fork run, and uses the newest matching push run", () => {

    const older = 104;
    const newer = 105;
    const wrongCommit = 106;
    const fork = 107;
    const result = wait(
      fixture({
        integrationRuns: runList(
          run(wrongCommit, { head: OTHER }),

          run(fork, { repository: FORK_REPO }),
          run(older),
          run(newer),
        ),

        extraJobs: {
          [older]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
            job("integration"),
          ),

          [newer]: jobs(
            job("integration-kore"),
            job("integration-harness"),
            job("integration"),
          ),

          [wrongCommit]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
          ),

          [fork]: jobs(
            job("integration-kore", "completed", "failure"),
            job("integration-harness"),
          ),
        },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
  });

  it("fails at the time limit when only a run of another commit and a fork run exist", () => {

    const wrongCommit = 106;
    const fork = 107;
    const result = wait(
      fixture({
        integrationRuns: runList(
          run(wrongCommit, { head: OTHER }),
          run(fork, { repository: FORK_REPO }),
        ),
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(`integration.yml has no push run on ${SHA}`),
    );
  });
});

const greenIntegration = jobs(
  job("integration-kore"),
  job("integration-harness"),
  job("integration"),
);

describe("the release gate wait script pending release pull requests", () => {
  it("passes as before when no release pull request is open", () => {
    const result = wait(fixture({ pulls: [] }));

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("ignores an open pull request on another head branch and a release branch of a fork", () => {
    const otherBranch = 501;
    const forkBranch = 502;
    const result = wait(
      fixture({
        pulls: [
          pull(9790, OTHER_PENDING, {
            head: { ref: "feature/tidy", repo: { full_name: "corekraft/kore" } },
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
      pendingConcluded(
        RELEASE_PR,
        PENDING,
        "integration.yml run 301",
        "integration-kore",
        "failure",
      ),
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
      timedOut(
        pendingWaiting(
          RELEASE_PR,
          PENDING,
          "integration.yml run 301",
          "integration-kore",
          "in_progress",
        ),
      ),
    );
  });

  it("waits naming the pull request and the missing merge commit when its merge_commit_sha is null", () => {
    const result = wait(fixture({ pulls: [pull(RELEASE_PR, null)] }));

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(
        `release pull request #${RELEASE_PR} has no readable merge commit: merge_commit_sha is null. Rerun the release once GitHub sets it`,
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
        "integration.yml run 401",
        "integration-kore",
        "failure",
      ),
    );
  });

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

  it("fails closed naming the pull request list read when that read errors", () => {
    const result = wait(
      fixture({
        pulls: [pull(RELEASE_PR, PENDING)],
        faults: {
          pulls: [{ kind: "api-error", message: "HTTP 502 from GitHub" }],
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(
        "open release pull requests list request failed (exit 1): HTTP 502 from GitHub",
      ),
    );
  });

  it("reads the pull request list again after a failed read, and fails on the red pending commit it then finds", () => {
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
        faults: {
          pulls: [{ kind: "api-error", message: "HTTP 502 from GitHub" }],
        },
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "30" },
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      pendingConcluded(
        RELEASE_PR,
        PENDING,
        "integration.yml run 301",
        "integration-kore",
        "failure",
      ),
    );
  });

  it("fails closed naming the pending merge commit and the workflow when its run lookup errors", () => {
    const result = wait(
      fixture({
        pulls: [
          pull(RELEASE_PR, PENDING, {
            checkRuns: runList(run(302, { head: PENDING })),
          }),
        ],
        extraJobs: { 302: jobs(job("check")) },
        faults: {
          [`integrationRuns@${PENDING}`]: [
            { kind: "api-error", message: "HTTP 502 from GitHub" },
          ],
        },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOut(
        `release pull request #${RELEASE_PR} merge commit ${PENDING}: integration.yml push run request failed (exit 1): HTTP 502 from GitHub`,
      ),
    );
  });

  it("makes fewer than 1,000 gh calls an hour over a full wait, reading the list once and each finished run once", () => {
    const result = wait(
      fixture({
        pulls: [
          pull(RELEASE_PR, PENDING, {
            integrationRuns: runList(run(301, { head: PENDING })),
            checkRuns: runList(run(302, { head: PENDING })),
          }),
        ],
        extraJobs: {
          301: greenIntegration,
          302: jobs(job("check")),
        },
        checkJobs: [job("check", "in_progress", null)],
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "30", RELEASE_GATE_POLL_SECONDS: "180" },
    );

    const polls = result.sleeps.length;
    expect(result.status).toBe(1);
    expect(polls).toBeGreaterThan(10);
    expect(result.calls.filter((call) => call.includes("/pulls?"))).toHaveLength(1);
    expect(
      result.calls.filter((call) => call.includes(`head_sha=${PENDING}`)),
    ).toHaveLength(2);
    expect(
      result.calls.filter((call) => call.includes("/actions/runs/301/jobs")),
    ).toHaveLength(1);
    expect(
      result.calls.filter((call) => call.includes("/actions/runs/302/jobs")),
    ).toHaveLength(1);
    const callsPerHour = (result.calls.length * 3600) / (polls * 180);
    expect(callsPerHour).toBeLessThan(1000);
  });
});
