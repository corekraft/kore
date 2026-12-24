import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatherChecks } from "./checks.js";
import { fullRunOf } from "./full-run.js";
import { mergeCheck } from "./full-run-merge.js";
import { HEAD, REVIEWERS, view } from "./checks-support.js";

vi.mock("./checks-review.js", () => ({
  principlesCheck: vi.fn(async () => ({ result: "pass" })),
  reviewCheck: vi.fn(() => ({ result: "pass" })),
  current: vi.fn(),
}));
vi.mock("./full-run.js", () => ({
  coverage: vi.fn(),
  fullRunOf: vi.fn(),
}));
vi.mock("./full-run-merge.js", () => ({
  mergeCheck: vi.fn(),
}));

const runner = { run: vi.fn() };
const ROOT = "/repo";
const TARGET = {
  repo: "corekraft/kore",
  pr: 7,
  runs: [{ databaseId: 777, headSha: HEAD, url: "https://example.com/777" }],
  mergedResult: true,
  trust: undefined,
};
const JOBS = [{ name: "unit-kore", steps: [] }];
const RUN = { check: { result: "pass" as const }, jobs: JOBS };

const gather = (target: object) =>
  gatherChecks(
    runner as never,
    ROOT,
    target as typeof TARGET,
    view(),
    REVIEWERS,
  );

beforeEach(() => {
  vi.mocked(fullRunOf).mockReset();
  vi.mocked(fullRunOf).mockResolvedValue(RUN);
  vi.mocked(mergeCheck).mockReset();
  vi.mocked(mergeCheck).mockReturnValue({ result: "pass" });
});

describe("gatherChecks gives the merged-result check the jobs of the full run it reads", () => {
  it("reads the full run once, for the target and the head", async () => {
    await gather(TARGET);

    expect(fullRunOf).toHaveBeenCalledExactlyOnceWith(
      runner,
      ROOT,
      TARGET,
      expect.objectContaining({ headSha: HEAD }),
    );
  });

  it("gives the merge check the jobs of the full run", async () => {
    await gather(TARGET);

    expect(mergeCheck).toHaveBeenCalledWith(JOBS, expect.any(String));
  });

  it("reports the result the merge check returns as the merged-result check", async () => {
    vi.mocked(mergeCheck).mockReturnValue({
      result: "fail",
      detail: "unit-kore: no step",
    });

    const checks = await gather(TARGET);

    expect(checks.mergedResult).toEqual({
      result: "fail",
      detail: "unit-kore: no step",
    });
  });

  it("gives the merge check the reason the full run could not be read when the run is unreadable", async () => {
    vi.mocked(fullRunOf).mockResolvedValue({
      check: { result: "missing", detail: "gh run view 777 failed: HTTP 500" },
    });

    await gather(TARGET);

    expect(mergeCheck).toHaveBeenCalledWith(
      undefined,
      "gh run view 777 failed: HTTP 500",
    );
  });

  it("keeps the coverage check of the full run beside the merged-result check", async () => {
    const checks = await gather(TARGET);

    expect(checks.coverage).toEqual(RUN.check);
  });

  it("gives no merged-result check and runs no merge check when the target does not ask for one", async () => {
    const checks = await gather({ ...TARGET, mergedResult: undefined });

    expect(checks).not.toHaveProperty("mergedResult");
    expect(mergeCheck).not.toHaveBeenCalled();
  });
});
