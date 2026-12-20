import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  listCalls,
  measure,
  NOW,
  run,
  type Raw,
} from "./run-measure-fixtures.js";
import { measureRuns } from "./run-measure.js";

const spread = (count: number, step = 90): Raw[] =>
  Array.from({ length: count }, (_, index) =>
    run(index + 1, "check.yml", index * step, { queue: 60, wall: 600 }),
  );

describe("measureRuns: reading the run list in windows", () => {
  it("reads the runs of the last 24 hours in one window when the listing is short, and counts its list call", async () => {
    const { runner, result } = measure({
      runs: [run(1, "check.yml", 100, { queue: 60, wall: 600 })],
    });
    expect(await result).toMatchObject({ ghCalls: 2, listCalls: 1, runs: 1 });
    expect(listCalls(runner)).toHaveLength(1);
    for (const [, args] of runner.mock.calls) {
      expect(args).not.toContain("--method");
      expect(args).not.toContain("-X");
    }
  });

  it("halves a window whose listing is near 1,000 runs, and counts each run once", async () => {
    const { result } = measure({ runs: spread(950) });
    expect(await result).toMatchObject({ listCalls: 11, runs: 950 });
  });

  it("reads 2,500 runs of a day in windows that stay under the list cap", async () => {
    const { result } = measure({ runs: spread(2500, 34) });
    const got = await result;
    expect(got).toMatchObject({ runs: 2500 });
    expect(got).toHaveProperty("listCalls");
    expect((got as { listCalls: number }).listCalls).toBeLessThan(50);
  });

  it("refuses a window of one minute that still lists more runs than GitHub lists, rather than read part of it", async () => {
    const { result } = measure({
      runs: Array.from({ length: 1001 }, (_, index) =>
        run(index + 1, "check.yml", 1000, { queue: 0, wall: 1 }),
      ),
    });
    expect(await result).toEqual(
      expect.stringContaining("still lists 1001 runs"),
    );
  });
});

describe("measureRuns: each workflow's queue wait and wall minutes", () => {
  it("gives the runs, the reruns, the queue wait and the wall minutes of each workflow, from the first attempt", async () => {
    const { result } = measure({
      runs: [
        run(1, "check.yml", 100, { queue: 120, wall: 600 }),
        run(2, "check.yml", 200, { queue: 300, wall: 900 }),
        run(3, "check.yml", 300, { queue: 0, wall: 60, attempt: 2 }),
        run(4, "integration.yml", 400, { queue: 60, wall: 600 }),
      ],
    });
    expect(await result).toMatchObject({
      runs: 4,
      workflows: [
        {
          workflow: "check.yml",
          runs: 3,
          reruns: 1,
          measured: 2,
          queueSecondsTotal: 420,
          queueSecondsMax: 300,
          wallMinutes: 25,
        },
        {
          workflow: "integration.yml",
          runs: 1,
          reruns: 0,
          measured: 1,
          queueSecondsTotal: 60,
          queueSecondsMax: 60,
          wallMinutes: 10,
        },
      ],
    });
  });
});

describe("measureRuns: refusals and reads", () => {
  it("refuses before any list call when the core requests left cannot cover the list calls", async () => {
    const { runner, result } = measure({ remaining: 1520 });
    expect(await result).toEqual(
      expect.stringContaining("at most 50 list calls"),
    );
    expect(listCalls(runner)).toHaveLength(0);
  });

  it("refuses with the sign-in hint when gh cannot list the runs", async () => {
    const got = await measure({ failRuns: "HTTP 500 Server Error" }).result;
    expect(got).toEqual(
      expect.stringContaining(
        "gh api actions runs failed: HTTP 500 Server Error",
      ),
    );
    expect(got).toEqual(expect.stringContaining("gh auth status"));
  });

  it("refuses a repository name that is not owner and name, before any gh call", async () => {
    const runner = vi.fn<Runner["run"]>();
    expect(
      await measureRuns(
        { runner: { run: runner } },
        { repo: "kore", now: NOW },
      ),
    ).toEqual(
      expect.stringContaining('No repository named "kore". Pass owner/name'),
    );
    expect(runner).not.toHaveBeenCalled();
  });
});
