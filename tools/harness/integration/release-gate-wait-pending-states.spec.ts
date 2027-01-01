import { describe, expect, it } from "vitest";
import {
  fixture,
  job,
  jobs,
  pageLimit,
  passedLine,
  PENDING,
  pendingConcluded,
  pull,
  RELEASE_PR,
  run,
  runList,
  SHA,
  listAdvice,
  timedOutWith,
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
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
  });

  it("asks GitHub for the closed pull requests of the release branch of this repository only", () => {
    const result = wait(fixture({ pulls: [] }));

    expect(
      result.calls.filter((call) => call.includes("/pulls?")),
    ).toStrictEqual([
      "api repos/corekraft/kore/pulls?state=closed&base=main&head=corekraft:release-please--branches--main&per_page=100&page=1",
    ]);
  });
});

const taggedPage = (first: number) =>
  Array.from({ length: 100 }, (_, index) =>
    pull(first + index, null, { state: "tagged" }),
  );

describe("the release gate wait script pages of merged release pull requests", () => {
  it("reads a second page after a full page of 100 pull requests, and fails on a red merged untagged one on it", () => {
    const result = wait(
      fixture({
        pulls: [...taggedPage(1000), redPull("merged")],
        extraJobs: { 301: redIntegration, 302: jobs(job("check")) },
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
  });

  it("passes a full page of 100 pull requests that an empty second page follows", () => {
    const result = wait(fixture({ pulls: taggedPage(1000) }));

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.stderr).toBe("");
    expect(result.calls.filter((call) => call.includes("/pulls?")).length).toBe(
      2,
    );
  });
});

describe("the release gate wait script page limit of merged release pull requests", () => {
  it("waits when the second page of the list cannot be read, and does not pass", () => {
    const result = wait(
      fixture({
        pulls: taggedPage(1000),
        faults: {
          "pulls@2": [{ kind: "api-error", message: "HTTP 502 from GitHub" }],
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

  it("refuses past the page limit of 10 full pages, naming the limit, and never reads an eleventh page", () => {
    const result = wait(
      fixture({
        pulls: Array.from({ length: 1000 }, (_, index) =>
          pull(1000 + index, null, { state: "tagged" }),
        ),
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(pageLimit);
    expect(result.sleeps).toStrictEqual([]);
    expect(
      result.calls.filter((call) => call.includes("/pulls?")),
    ).toHaveLength(10);
  });
});

describe("the release gate wait script page of 99 merged release pull requests", () => {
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
      pendingConcluded(RELEASE_PR, PENDING, "integration-kore", "failure", 301),
    );
  });
});

describe("the release gate wait script names the advice for a merged untagged release pull request", () => {
  it("gives the pending rerun advice when a job of a merged untagged release pull request merge commit is cancelled", () => {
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
            job("integration-kore", "completed", "cancelled"),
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
        "integration-kore",
        "cancelled",
        301,
      ),
    );
  });

  it("gives the pending rerun advice when a job of a merged untagged release pull request merge commit is skipped", () => {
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
            job("integration-kore"),
            job("integration-harness", "completed", "skipped"),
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
        "integration-harness",
        "skipped",
        301,
      ),
    );
  });
});

describe("the release gate wait script when a merged untagged release pull request merge commit is the triggering commit", () => {
  it("gives only the pending advice when the merge commit of a merged untagged release pull request is the triggering commit", () => {
    const result = wait(
      fixture({
        integrationRuns: runList(run(301)),
        checkRuns: runList(run(302)),
        pulls: [pull(RELEASE_PR, SHA)],
        extraJobs: {
          301: jobs(
            job("integration-kore", "completed", "cancelled"),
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
      pendingConcluded(RELEASE_PR, SHA, "integration-kore", "cancelled", 301),
    );
  });
});
