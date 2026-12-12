import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { gatherChecks } from "./checks.js";
import { MERGE_JOBS, MERGE_STEP } from "./full-run-merge.js";
import { HEAD, REVIEWERS, ok, view } from "./checks-support.js";

vi.mock("./checks-review.js", () => ({
  principlesCheck: vi.fn(async () => ({ result: "pass" })),
  reviewCheck: vi.fn(() => ({ result: "pass" })),
  current: vi.fn(),
}));

const runner = { run: vi.fn<Runner["run"]>() };
const ROOT = "/repo";
const RUN_URL = "https://github.com/corekraft/kore/actions/runs/777";
const TARGET = {
  repo: "corekraft/kore",
  pr: 7,
  runs: [{ databaseId: 777, headSha: HEAD, url: RUN_URL }],
  mergedResult: true,
};

type Step = { name: string; conclusion: string };

const runWithJobs = (jobs: { name: string; steps: Step[] }[]) =>
  ok(
    JSON.stringify({
      status: "completed",
      url: RUN_URL,
      jobs: [
        { name: "full", conclusion: "success", steps: [] },
        ...jobs.map((job) => ({ ...job, conclusion: "success" })),
      ],
    }),
  );

const mergedJobs = () =>
  MERGE_JOBS.map((name) => ({
    name,
    steps: [{ name: MERGE_STEP, conclusion: "success" }],
  }));

const gather = (target: object) =>
  gatherChecks(runner, ROOT, target as typeof TARGET, view(), REVIEWERS);

beforeEach(() => {
  runner.run.mockReset();
});

describe("gatherChecks gives the merged-result check from the steps of the full run", () => {
  it("refuses the merged-result check when a merge job lacks the merge step, and names the job", async () => {
    const jobs = mergedJobs();
    jobs[0] = { name: "unit-kore", steps: [] };
    runner.run.mockResolvedValueOnce(runWithJobs(jobs));

    const checks = await gather(TARGET);

    expect(checks.mergedResult?.result).toBe("fail");
    expect(checks.mergedResult?.detail).toContain("unit-kore");
  });

  it("passes the merged-result check when every merge job holds the merge step with success", async () => {
    runner.run.mockResolvedValueOnce(runWithJobs(mergedJobs()));

    const checks = await gather(TARGET);

    expect(checks.mergedResult).toEqual({ result: "pass" });
  });

  it("reads the full run once for both the coverage check and the merged-result check", async () => {
    runner.run.mockResolvedValueOnce(runWithJobs(mergedJobs()));

    await gather(TARGET);

    expect(runner.run).toHaveBeenCalledExactlyOnceWith(
      "gh",
      expect.arrayContaining(["run", "view", "777"]),
      { cwd: ROOT },
    );
  });

  it("fails the merged-result check closed when the run cannot be read", async () => {
    runner.run.mockResolvedValueOnce({
      stdout: "",
      stderr: "HTTP 500",
      code: 1,
    });

    const checks = await gather(TARGET);

    expect(checks.mergedResult?.result).toBe("missing");
    expect(checks.mergedResult?.detail).toContain("HTTP 500");
  });

  it("gives no merged-result check when the target does not ask for one", async () => {
    runner.run.mockResolvedValueOnce(runWithJobs(mergedJobs()));

    const checks = await gather({ ...TARGET, mergedResult: undefined });

    expect(checks).not.toHaveProperty("mergedResult");
  });
});
