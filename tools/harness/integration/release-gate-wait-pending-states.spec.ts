import { describe, expect, it } from "vitest";
import {
  fixture,
  fullPage,
  job,
  jobs,
  passedLine,
  PENDING,
  pendingConcluded,
  pull,
  RELEASE_PR,
  run,
  runList,
  wait,
} from "./release-gate-wait-support.js";

const redIntegration = jobs(
  job("integration-kore", "completed", "failure"),
  job("integration-harness"),
  job("integration"),
);

const redPull = (state: "open" | "merged" | "tagged") =>
  pull(RELEASE_PR, PENDING, {
    state,
    integrationRuns: runList(run(301, { head: PENDING })),
    checkRuns: runList(run(302, { head: PENDING })),
  });

describe("the release gate wait script release pull request states", () => {
  it("does not wait for an open release pull request, even one whose merge commit is red", () => {
    const result = wait(
      fixture({
        pulls: [redPull("open")],
        extraJobs: { 301: redIntegration, 302: jobs(job("check")) },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("does not check a tagged release pull request, even one whose merge commit is red", () => {
    const result = wait(
      fixture({
        pulls: [redPull("tagged")],
        extraJobs: { 301: redIntegration, 302: jobs(job("check")) },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
  });

  it("fails on a merged untagged release pull request whose merge commit is red", () => {
    const result = wait(
      fixture({
        pulls: [redPull("merged")],
        extraJobs: { 301: redIntegration, 302: jobs(job("check")) },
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

  it("asks GitHub for the closed pull requests of the release branch of this repository only", () => {
    const result = wait(fixture({ pulls: [] }));

    expect(
      result.calls.filter((call) => call.includes("/pulls?")),
    ).toStrictEqual([
      "api repos/corekraft/kore/pulls?state=closed&base=main&head=corekraft:release-please--branches--main&per_page=100",
    ]);
  });
});

describe("the release gate wait script full page of merged release pull requests", () => {
  it("refuses a full page of 100 pull requests at once, naming the page, so a later release pull request cannot read as none", () => {
    const result = wait(
      fixture({
        pulls: Array.from({ length: 100 }, (_, index) =>
          pull(1000 + index, null, { state: "tagged" }),
        ),
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(fullPage);
    expect(result.sleeps).toStrictEqual([]);
  });

  it("reads a page of 99 pull requests in full and fails on the red merged untagged one on it", () => {
    const tagged = Array.from({ length: 98 }, (_, index) =>
      pull(1000 + index, null, { state: "tagged" }),
    );
    const result = wait(
      fixture({
        pulls: [...tagged, redPull("merged")],
        extraJobs: { 301: redIntegration, 302: jobs(job("check")) },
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
});
