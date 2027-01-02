import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  concluded,
  fixture,
  GROUP,
  GROUP_PENDING,
  job,
  jobs,
  OTHER,
  passedLine,
  PENDING,
  pull,
  RELEASE_PR,
  run,
  runList,
  SHA,
  wait,
} from "./release-gate-wait-support.js";

function gateWithOverlayText(data: unknown, text: string) {
  const dir = mkdtempSync(join(tmpdir(), "harness-release-gate-overlay-"));
  try {
    const overlay = join(dir, "environment.yaml");
    writeFileSync(overlay, text);
    return wait(data, { RELEASE_GATE_OVERLAY: overlay });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function gateWithOverlay(data: unknown, features: Record<string, unknown>) {
  return gateWithOverlayText(data, JSON.stringify({ name: "local", features }));
}

function withGroupRunOn(data: unknown) {
  return gateWithOverlay(data, { "main-group-run": true });
}

const noPushRuns = { integrationRuns: runList(), checkRuns: runList() };

const noGroupRunAdvice =
  "No workflow starts a group run for one commit yet, so main-group-run must stay off until one does. Set features.main-group-run to false in infra/environments/local/environment.yaml in a new commit on main.";

describe("the release gate with the main-group-run flag on", () => {
  it("passes on a green group run on the exact commit", () => {
    const result = withGroupRunOn(
      fixture({ ...noPushRuns, groupRuns: runList(run(GROUP)) }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(
      `Commit ${SHA} passed main-suite.yml group-run.\n`,
    );
    expect(result.stderr).toBe("");
  });

  it("refuses a commit that has only a later green group run", () => {
    const result = withGroupRunOn(
      fixture({
        ...noPushRuns,
        groupRuns: runList(run(GROUP, { head: OTHER })),
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(`main-suite.yml has no push run on ${SHA}`);
  });

  it("does not count the green push runs of integration.yml and check.yml", () => {
    const result = withGroupRunOn(fixture({ groupRuns: runList() }));

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(`main-suite.yml has no push run on ${SHA}`);
    expect(
      result.calls.some(
        (call) =>
          call.includes("integration.yml") || call.includes("check.yml"),
      ),
    ).toBe(false);
  });

  it("fails at once and names the job when the group run concludes failure", () => {
    const result = withGroupRunOn(
      fixture({
        ...noPushRuns,
        groupRuns: runList(run(GROUP)),
        groupJobs: [job("group-run", "completed", "failure")],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      concluded("main-suite.yml", "group-run", "failure"),
    );
  });

  it("names a cancelled group run and says a later commit does not clear it", () => {
    const result = withGroupRunOn(
      fixture({
        ...noPushRuns,
        groupRuns: runList(run(GROUP)),
        groupJobs: [job("group-run", "completed", "cancelled")],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe(
      `::error::main-suite.yml job group-run concluded cancelled in a cancelled run on commit ${SHA}. Rerun the cancelled run, then start release.yaml again. A group run on a later commit does not count.\n`,
    );
  });
});

describe("the release gate with the main-group-run flag on, for pending pull requests and the overlay", () => {
  it("needs a green group run on the merge commit of a pending release pull request", () => {
    const result = withGroupRunOn(
      fixture({
        ...noPushRuns,
        groupRuns: runList(run(GROUP)),
        pulls: [
          pull(RELEASE_PR, PENDING, {
            groupRuns: runList(run(GROUP_PENDING, { head: PENDING })),
          }),
        ],
        extraJobs: { [GROUP_PENDING]: jobs(job("group-run")) },
      }),
    );

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(
      `Commit ${SHA} passed main-suite.yml group-run.\n` +
        `Release pull request #${RELEASE_PR} merge commit ${PENDING} passed main-suite.yml group-run.\n`,
    );
  });

  it("refuses an overlay whose main-group-run is neither true nor false", () => {
    const result = gateWithOverlay(fixture(), { "main-group-run": "yes" });

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(
      "The release gate cannot read the flag main-group-run",
    );
  });
});

describe("the release gate with the main-group-run flag on, without a group run to read", () => {
  it("refuses a pending release pull request whose merge commit has no group run, and says no workflow starts one yet", () => {
    const result = withGroupRunOn(
      fixture({
        ...noPushRuns,
        groupRuns: runList(run(GROUP)),
        pulls: [pull(RELEASE_PR, PENDING)],
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(
      `release pull request #${RELEASE_PR} merge commit ${PENDING}: main-suite.yml has no push run on ${PENDING}`,
    );
    expect(result.stderr).toContain(noGroupRunAdvice);
    expect(result.stderr).not.toContain("Run main-suite.yml");
    expect(result.stderr).not.toContain("push run on main");
  });

  it("refuses a commit with no group run, and says no workflow starts one yet", () => {
    const result = withGroupRunOn(
      fixture({ ...noPushRuns, groupRuns: runList() }),
    );

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(
      `The release gate timed out after 0 seconds on commit ${SHA}: main-suite.yml has no push run on ${SHA}. ${noGroupRunAdvice}`,
    );
    expect(result.stderr).not.toContain("fix what blocks it");
  });

  it("refuses an empty overlay file rather than reading the flag as off", () => {
    const result = gateWithOverlayText(fixture(), "");

    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(
      "The release gate cannot read the flag main-group-run",
    );
  });
});

describe("the release gate with the main-group-run flag off", () => {
  it("reads the push runs and no group run, as the gate did before the flag", () => {
    const result = wait(fixture({ groupRuns: runList(run(GROUP)) }));

    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(passedLine);
    expect(result.calls.some((call) => call.includes("main-suite.yml"))).toBe(
      false,
    );
  });
});
