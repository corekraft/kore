import { describe, expect, it } from "vitest";
import {
  cancelledRun,
  concluded,
  fixture,
  FORK_REPO,
  job,
  jobs,
  OTHER,
  passedLine,
  run,
  runList,
  SHA,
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

  it("fails at once when integration-harness has conclusion skipped", () => {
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
      concluded("integration.yml", "integration-harness", "skipped"),
    );
  });

  it("fails at once when check has conclusion cancelled", () => {
    const result = wait(
      fixture({ checkJobs: [job("check", "completed", "cancelled")] }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      cancelledRun("check.yml", "check", "cancelled"),
    );
  });

  it("fails at once when integration-harness has conclusion cancelled", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore"),
          job("integration-harness", "completed", "cancelled"),
          job("integration"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      cancelledRun("integration.yml", "integration-harness", "cancelled"),
    );
  });

  it("names the cancelled run when check fails and a sibling job has conclusion cancelled", () => {
    const result = wait(
      fixture({
        checkJobs: [
          job("fast", "completed", "cancelled"),
          job("scan", "completed", "cancelled"),
          job("knowledge-base", "completed", "cancelled"),
          job("changes", "completed", "cancelled"),
          job("check", "completed", "failure"),
          job("static-checks", "completed", "cancelled"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      cancelledRun("check.yml", "check", "failure"),
    );
  });

  it("prints the old line when a job fails and no job has conclusion cancelled", () => {
    const result = wait(
      fixture({
        checkJobs: [
          job("static-checks"),
          job("check", "completed", "failure"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(concluded("check.yml", "check", "failure"));
  });

  it("prints both lines when integration has a cancelled job and check fails", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore", "completed", "failure"),
          job("integration-harness"),
          job("integration", "completed", "cancelled"),
        ],
        checkJobs: [
          job("static-checks"),
          job("check", "completed", "failure"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      cancelledRun("integration.yml", "integration-kore", "failure") +
        concluded("check.yml", "check", "failure"),
    );
  });
});

describe("the release gate wait script polling", () => {
  it("keeps both run ids and makes four calls on the first poll and two on each later poll", () => {
    const result = wait(
      fixture({
        integrationJobs: [
          job("integration-kore", "in_progress", null),
          job("integration-harness", "in_progress", null),
          job("integration"),
        ],
        checkJobs: [job("check", "in_progress", null)],
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "3", RELEASE_GATE_POLL_SECONDS: "0" },
    );

    expect(result.status).toBe(1);
    expect(result.calls).toHaveLength(8);
    expect(
      result.calls.filter((call) => call.includes("integration.yml/runs")),
    ).toHaveLength(1);
    expect(
      result.calls.filter((call) => call.includes("check.yml/runs")),
    ).toHaveLength(1);
    expect(
      result.calls.filter((call) => call.includes("/jobs?per_page=100")),
    ).toHaveLength(6);
  });

  it("sleeps 180 seconds between polls by default", () => {
    const result = wait(
      fixture({ checkJobs: [job("check", "in_progress", null)] }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "3" },
      { unset: ["RELEASE_GATE_POLL_SECONDS"] },
    );

    expect(result.status).toBe(1);
    expect(result.sleeps).toEqual(["180", "180"]);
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
