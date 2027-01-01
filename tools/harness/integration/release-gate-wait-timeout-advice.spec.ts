import { describe, expect, it } from "vitest";
import {
  fixture,
  job,
  jobs,
  ownAdvice,
  pendingAdvice,
  pendingWaiting,
  PENDING,
  pull,
  RELEASE_PR,
  run,
  runList,
  SHA,
  timedOutWith,
  wait,
} from "./release-gate-wait-support.js";

const pendingRerunAdvice = `Inspect the push runs of integration.yml and check.yml on ${PENDING}. If a run failed or was cancelled, rerun it. When both runs end with success, start release.yaml again.`;

const noPushRunAdvice = `If ${PENDING} has no push run, a new release run does not clear it. Wait for its push run on main to end with success, then start release.yaml again, or ask owner-main how to clear release pull request #${RELEASE_PR}.`;

const listAdvice = `Inspect the request repos/corekraft/kore/pulls?state=closed&base=main&head=corekraft:release-please--branches--main, which lists the merged untagged release pull requests.`;

describe("the release gate wait script timeout advice names the wait", () => {
  it("says a new release run does not clear a pending merge commit that has no push run", () => {
    const result = wait(fixture({ pulls: [pull(RELEASE_PR, PENDING)] }));

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `::error::The release gate timed out after 0 seconds: release pull request #${RELEASE_PR} merge commit ${PENDING}: integration.yml has no push run on ${PENDING}; release pull request #${RELEASE_PR} merge commit ${PENDING}: check.yml has no push run on ${PENDING}. ${noPushRunAdvice}\n`,
    );
  });

  it("says to rerun a failed run and start release.yaml again while a pending merge commit's push run still runs", () => {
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
        [pendingRerunAdvice],
      ),
    );
  });
});

describe("the release gate wait script timeout advice names the wait", () => {
  it("names the pull request list and says to inspect it when the list read fails and the time limit ends the wait", () => {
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

  it("keeps the own-commit advice next to the pending merge commit advice when both waits time out", () => {
    const result = wait(
      fixture({
        checkJobs: [job("check", "in_progress", null)],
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
      `::error::The release gate timed out after 0 seconds on commit ${SHA}: check.yml job check is still in_progress; ${pendingWaiting(RELEASE_PR, PENDING, "integration.yml run 301", "integration-kore", "in_progress")}. ${ownAdvice} ${pendingAdvice(PENDING)}\n`,
    );
  });
});
