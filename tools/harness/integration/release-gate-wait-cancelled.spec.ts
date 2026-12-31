import { describe, expect, it } from "vitest";
import {
  cancelledRun,
  concluded,
  fixture,
  job,
  wait,
} from "./release-gate-wait-support.js";

describe("the release gate wait script cancelled run", () => {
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
});

describe("the release gate wait script failure lines", () => {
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
