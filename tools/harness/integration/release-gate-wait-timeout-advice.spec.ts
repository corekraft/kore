import { describe, expect, it } from "vitest";
import {
  fixture,
  job,
  jobs,
  noPushRunAdvice,
  ownAdvice,
  pendingAdvice,
  pendingWaiting,
  PENDING,
  pull,
  RELEASE_PR,
  run,
  runList,
  SHA,
  wait,
} from "./release-gate-wait-support.js";

describe("the release gate wait script timeout advice names the wait", () => {
  it("says a new release run does not clear a pending merge commit that has no push run", () => {
    const result = wait(fixture({ pulls: [pull(RELEASE_PR, PENDING)] }));

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `::error::The release gate timed out after 0 seconds: release pull request #${RELEASE_PR} merge commit ${PENDING}: integration.yml has no push run on ${PENDING}; release pull request #${RELEASE_PR} merge commit ${PENDING}: check.yml has no push run on ${PENDING}. ${pendingAdvice(PENDING)} ${noPushRunAdvice(RELEASE_PR, PENDING)}\n`,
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
