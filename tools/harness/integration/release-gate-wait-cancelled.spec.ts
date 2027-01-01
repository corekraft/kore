import { describe, expect, it } from "vitest";
import {
  cancelledRun,
  concluded,
  fixture,
  job,
  skippedJob,
  wait,
} from "./release-gate-wait-support.js";

describe("cancelled run messages", () => {
  it("fails at once when check reports cancelled", () => {
    const result = wait(
      fixture({ checkJobs: [job("check", "completed", "cancelled")] }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      cancelledRun("check.yml", "check", "cancelled"),
    );
  });

  it("fails at once when integration-harness reports cancelled", () => {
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

  it("names the cancelled run when a sibling job reports cancelled", () => {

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
});

describe("failure lines", () => {
  it("keeps the old line for a failed job", () => {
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

  it("adds a line when a sibling job reports cancelled", () => {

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

describe("skipped job message", () => {

  it("names the cause and the way out when a job reports skipped", () => {

    const result = wait(
      fixture({
        checkJobs: [job("static-checks", "completed", "skipped"), job("check", "completed", "skipped")],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(skippedJob("check.yml", "check"));
  });

  it("keeps the failure and the cancellation text", () => {
    const failed = wait(
      fixture({ checkJobs: [job("check", "completed", "failure")] }),
    );
    const cancelled = wait(
      fixture({
        checkJobs: [job("check", "completed", "cancelled")],
      }),
    );

    expect(failed.status).toBe(1);
    expect(failed.stdout).toBe("");
    expect(failed.stderr).toBe(concluded("check.yml", "check", "failure"));
    expect(cancelled.status).toBe(1);
    expect(cancelled.stdout).toBe("");
    expect(cancelled.stderr).toBe(
      cancelledRun("check.yml", "check", "cancelled"),
    );
  });

  it("keeps the cancellation text in a cancelled run", () => {
    const result = wait(
      fixture({
        checkJobs: [
          job("static-checks", "completed", "cancelled"),
          job("check", "completed", "skipped"),
        ],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      cancelledRun("check.yml", "check", "skipped"),
    );
  });
});

describe("polling", () => {

  it("keeps both run ids and makes nine calls over three polls", () => {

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
    expect(result.calls).toHaveLength(9);
    expect(
      result.calls.filter((call) => call.includes("/pulls?state=open")),
    ).toHaveLength(1);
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
