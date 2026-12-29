import { describe, expect, it, vi } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import {
  MERGE_JOBS,
  MERGE_STEP,
  MERGED_RESULT_FLAG,
  UNSHARDED_MERGE_JOBS,
  mergeCheck,
  mergedResultGateOn,
} from "./full-run-merge.js";
import { localFlagOn } from "./self-change-flag.js";

vi.mock("./self-change-flag.js");

type Step = { name: string; conclusion: string };

const job = (name: string, steps: Step[]) => ({ name, steps });

const mergedJob = (name: string) =>
  job(name, [{ name: MERGE_STEP, conclusion: "success" }]);

const everyMergeJobMerged = () => MERGE_JOBS.map((name) => mergedJob(name));

const everyUnshardedJobMerged = () =>
  UNSHARDED_MERGE_JOBS.map((name) => mergedJob(name));

const UNREAD = "the run view could not be read";

describe("mergeCheck passes a full run whose merge jobs all merged main", () => {
  it("passes when each merge job holds the merge step with the conclusion success", () => {
    expect(mergeCheck(everyMergeJobMerged(), UNREAD)).toEqual({
      result: "pass",
    });
  });

  it("passes a run of the unsharded layout, with the job unit-harness and no shard job", () => {
    expect(mergeCheck(everyUnshardedJobMerged(), UNREAD)).toEqual({
      result: "pass",
    });
  });
});

describe("mergeCheck refuses a full run that mixes the sharded and the unsharded layouts", () => {
  it("refuses unit-harness beside a shard job, and names both jobs and the fix", () => {
    const jobs = [
      ...everyUnshardedJobMerged(),
      mergedJob("unit-harness-shard-1"),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("unit-harness");
    expect(check.detail).toContain("unit-harness-shard-1");
    expect(check.detail).toContain("harness queue merge");
  });

  it("refuses the sharded layout that also keeps the job unit-harness", () => {
    const jobs = [...everyMergeJobMerged(), mergedJob("unit-harness")];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("mixes");
    expect(check.detail).toContain("unit-harness");
    expect(check.detail).toContain("unit-harness-merge");
  });
});

describe("mergeCheck judges the unsharded layout by its own job names", () => {
  it("refuses an unsharded run with no static-checks job, and names it", () => {
    const jobs = UNSHARDED_MERGE_JOBS.filter(
      (name) => name !== "static-checks",
    ).map((name) => mergedJob(name));

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("static-checks");
  });

  it("refuses an unsharded run whose unit-harness merge step was skipped, and names its job", () => {
    const jobs = [
      mergedJob("unit-kore"),
      job("unit-harness", [{ name: MERGE_STEP, conclusion: "skipped" }]),
      mergedJob("static-checks"),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("unit-harness");
    expect(check.detail).toContain("skipped");
  });
});

describe("mergeCheck judges the kore layout by its own shard jobs, apart from the harness layout", () => {
  const koreShard = (index: 1 | 2) => mergedJob(`unit-kore-shard-${index}`);

  it("passes the old one-job layout, with unit-kore and no kore shard job", () => {
    expect(mergeCheck(everyUnshardedJobMerged(), UNREAD)).toEqual({
      result: "pass",
    });
  });

  it("passes the new layout when both kore shard jobs and unit-kore each hold the merge step", () => {
    const jobs = [...everyMergeJobMerged(), koreShard(1), koreShard(2)];

    expect(mergeCheck(jobs, UNREAD)).toEqual({ result: "pass" });
  });

  it("refuses a kore shard job with no merge step, and names the job, the step and the fix", () => {
    const jobs = [
      ...everyMergeJobMerged(),
      job("unit-kore-shard-1", []),
      koreShard(2),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("unit-kore-shard-1");
    expect(check.detail).toContain(MERGE_STEP);
    expect(check.detail).toContain("harness queue merge");
  });

  it("refuses a run with only one kore shard job, and names the missing one", () => {
    const jobs = [...everyMergeJobMerged(), koreShard(1)];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("unit-kore-shard-2");
  });

  it("passes the new kore layout beside the unsharded harness layout", () => {
    const jobs = [...everyUnshardedJobMerged(), koreShard(1), koreShard(2)];

    expect(mergeCheck(jobs, UNREAD)).toEqual({ result: "pass" });
  });
});

describe("mergeCheck refuses a full run without the merge step", () => {
  it("refuses a merge job with no merge step, and names the job, the step and the fix", () => {
    const jobs = [
      job("unit-kore", []),
      mergedJob("unit-harness-shard-1"),
      mergedJob("unit-harness-shard-2"),
      mergedJob("unit-harness-merge"),
      mergedJob("static-checks"),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("unit-kore");
    expect(check.detail).toContain(MERGE_STEP);
    expect(check.detail).toContain("Merge origin/main into the branch, push");
    expect(check.detail).toContain("harness queue merge");
  });

  it("refuses a run with no merge job at all, and names the missing job", () => {
    const jobs = [
      mergedJob("unit-kore"),
      mergedJob("unit-harness-shard-1"),
      mergedJob("unit-harness-shard-2"),
      mergedJob("unit-harness-merge"),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("static-checks");
  });

  it("refuses a merge step that was skipped, and names its job and conclusion", () => {
    const jobs = [
      mergedJob("unit-kore"),
      mergedJob("unit-harness-shard-1"),
      job("unit-harness-shard-2", [
        { name: MERGE_STEP, conclusion: "skipped" },
      ]),
      mergedJob("unit-harness-merge"),
      mergedJob("static-checks"),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("fail");
    expect(check.detail).toContain("unit-harness-shard-2");
    expect(check.detail).toContain("skipped");
  });

  it("refuses a merge step that failed", () => {
    const jobs = [
      mergedJob("unit-kore"),
      mergedJob("unit-harness-shard-1"),
      mergedJob("unit-harness-shard-2"),
      mergedJob("unit-harness-merge"),
      job("static-checks", [{ name: MERGE_STEP, conclusion: "failure" }]),
    ];

    expect(mergeCheck(jobs, UNREAD).result).toBe("fail");
  });

  it("does not pass a merge step that has not finished", () => {
    const jobs = [
      mergedJob("unit-kore"),
      mergedJob("unit-harness-shard-1"),
      mergedJob("unit-harness-shard-2"),
      mergedJob("unit-harness-merge"),
      job("static-checks", [{ name: MERGE_STEP, conclusion: "" }]),
    ];

    const check = mergeCheck(jobs, UNREAD);

    expect(check.result).toBe("pending");
    expect(check.detail).toContain("static-checks");
  });
});

describe("mergeCheck fails closed when the run cannot be read", () => {
  it("refuses with the reason the run could not be read when the jobs are unknown", () => {
    const check = mergeCheck(undefined, UNREAD);

    expect(check.result).toBe("missing");
    expect(check.detail).toContain(UNREAD);
  });

  it("refuses a job whose steps are not a list", () => {
    const jobs = [
      { name: "unit-kore" },
      mergedJob("unit-harness-shard-1"),
      mergedJob("unit-harness-shard-2"),
      mergedJob("unit-harness-merge"),
      mergedJob("static-checks"),
    ];

    expect(mergeCheck(jobs, UNREAD).result).toBe("missing");
  });
});

describe("mergedResultGateOn reads the judge-merged-result flag from the local overlay", () => {
  const FS = {} as FileSystem;
  const ROOT = "/repo";

  it("is on when the local overlay sets the judge-merged-result flag true", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(true);

    expect(await mergedResultGateOn(FS, ROOT)).toBe(true);
    expect(localFlagOn).toHaveBeenCalledExactlyOnceWith(
      FS,
      ROOT,
      MERGED_RESULT_FLAG,
    );
  });

  it("is off when the local overlay sets the judge-merged-result flag false", async () => {
    vi.mocked(localFlagOn).mockResolvedValue(false);

    expect(await mergedResultGateOn(FS, ROOT)).toBe(false);
  });
});
