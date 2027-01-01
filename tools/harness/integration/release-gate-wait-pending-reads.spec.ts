import { describe, expect, it } from "vitest";
import {
  CHECK,
  fixture,
  greenIntegration,
  job,
  jobs,
  listAdvice,
  passedLine,
  pendingAdvice,
  pendingConcluded,
  PENDING,
  pull,
  RELEASE_PR,
  run,
  runList,
  timedOutWith,
  wait,
} from "./release-gate-wait-support.js";

describe("the release gate wait script pending release pull requests", () => {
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
      timedOutWith(
        "merged untagged release pull requests list request failed (exit 1): HTTP 502 from GitHub",
        [listAdvice],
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
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
  });
});

describe("the release gate wait script pending release pull requests", () => {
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
      timedOutWith(
        `release pull request #${RELEASE_PR} merge commit ${PENDING}: integration.yml push run request failed (exit 1): HTTP 502 from GitHub`,
        [pendingAdvice(PENDING)],
      ),
    );
  });

  it("makes fewer than 1,000 gh calls an hour over a full wait, reading the list in each poll and each finished run once", () => {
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
    expect(
      result.calls.filter((call) => call.includes("/pulls?")),
    ).toHaveLength(polls + 1);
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

const inProgressCheck = JSON.stringify(jobs(job("check", "in_progress", null)));

describe("the release gate wait script reads the pending release pull requests in every poll", () => {
  it("fails on a merged untagged release pull request that appears after the first poll", () => {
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
          pulls: [{ kind: "raw", body: "[]" }],
          [`jobs-${CHECK}`]: [
            { kind: "raw", body: inProgressCheck },
            { kind: "raw", body: inProgressCheck },
          ],
        },
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "30" },
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
    expect(
      result.calls.filter((call) => call.includes("/pulls?")),
    ).toHaveLength(2);
  });
});

describe("the release gate wait script reads the pending release pull requests in every poll", () => {
  it("fails on a merged untagged release pull request that appears in the poll where the own commit is green", () => {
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
          pulls: [{ kind: "raw", body: "[]" }],
          [`jobs-${CHECK}`]: [{ kind: "raw", body: inProgressCheck }],
        },
      }),
      { RELEASE_GATE_TIMEOUT_SECONDS: "30" },
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
  });
});

const emptyAnswer = [{ kind: "raw" as const, body: "" }];
const everyPageEmpty = Object.fromEntries(
  Array.from({ length: 10 }, (_, index) => [
    index === 0 ? "pulls" : `pulls@${index + 1}`,
    emptyAnswer,
  ]),
);

describe("the release gate wait script reads an empty pull request list answer as unreadable", () => {
  it("waits and reads the list again when every page answers with an empty body, and does not refuse at the page limit", () => {
    const result = wait(fixture({ faults: everyPageEmpty }), {
      RELEASE_GATE_TIMEOUT_SECONDS: "30",
    });

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
    expect(result.sleeps).toStrictEqual(["0"]);
    expect(
      result.calls.filter((call) => call.includes("/pulls?")),
    ).toHaveLength(2);
  });

  it("names the empty page as unreadable when the time limit ends the wait", () => {
    const result = wait(fixture({ faults: everyPageEmpty }));

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      timedOutWith(
        "merged untagged release pull requests list page 1 answer is unreadable: it is empty or has no length, so the page counts as not read and the gate reads it again in the next poll",
        [listAdvice],
      ),
    );
  });
});
