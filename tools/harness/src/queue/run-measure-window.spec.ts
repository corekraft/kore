import { describe, expect, it } from "vitest";
import { BASE, fakeGh, REPO, run } from "./run-measure-fixtures.js";
import { listRuns, type ListedRuns } from "./run-measure-window.js";

const DAY = { start: BASE, end: BASE + 86_400_000 };

const spread = (count: number, step = 90) =>
  Array.from({ length: count }, (_, index) => run(index + 1, index * step));

const listed = async (gh: ReturnType<typeof fakeGh>) => {
  const got = await listRuns(gh.runner, REPO, DAY);
  if (!got.ok) {
    throw new Error(got.message);
  }
  return got.value;
};

const listCallCount = (gh: ReturnType<typeof fakeGh>) =>
  gh.calls().filter(([, args]) => args[1] !== "rate_limit").length;

describe("listRuns: reading the run list in windows", () => {
  it("reads a short window in one list call, and makes only read calls", async () => {
    const gh = fakeGh({ runs: [run(1, 100)] });
    const got: ListedRuns = await listed(gh);
    expect(got.listCalls).toBe(1);
    expect(listCallCount(gh)).toBe(1);
    for (const [, args] of gh.calls()) {
      expect(args).not.toContain("--method");
      expect(args).not.toContain("-X");
    }
  });

  it("halves a window that lists near 1,000 runs, and gives each run once", async () => {
    const got = await listed(fakeGh({ runs: spread(950) }));
    expect(got.runs).toHaveLength(950);
    expect(got.listCalls).toBe(11);
  });

  it("reads 2,500 runs of a day in windows that stay under the list cap", async () => {
    const got = await listed(fakeGh({ runs: spread(2500, 34) }));
    expect(got.runs).toHaveLength(2500);
    expect(got.listCalls).toBeLessThan(50);
  });

  it("refuses a window of one minute that still lists more than 1,000 runs, rather than read part of it", async () => {
    const runs = Array.from({ length: 1001 }, (_, index) =>
      run(index + 1, 1000),
    );
    expect(await listRuns(fakeGh({ runs }).runner, REPO, DAY)).toEqual({
      ok: false,
      message: expect.stringContaining("still lists 1001 runs"),
    });
  });

  it("refuses when the windows need more list calls than the cap, rather than read part of the day", async () => {
    expect(
      await listRuns(fakeGh({ runs: spread(950) }).runner, REPO, DAY, {
        cap: 5,
      }),
    ).toEqual({
      ok: false,
      message: expect.stringContaining("more than 5 list calls"),
    });
  });
});

describe("listRuns: refusals before and during the reads", () => {
  it("refuses before any list call when the core requests left cannot cover the cap", async () => {
    const gh = fakeGh({ remaining: 1520, runs: [run(1, 100)] });
    expect(await listRuns(gh.runner, REPO, DAY)).toEqual({
      ok: false,
      message: expect.stringContaining("at most 50 list calls"),
    });
    expect(listCallCount(gh)).toBe(0);
  });

  it("refuses with the sign-in hint when gh cannot list the runs", async () => {
    const gh = fakeGh({ failRuns: "HTTP 500 Server Error" });
    expect(await listRuns(gh.runner, REPO, DAY)).toEqual({
      ok: false,
      message: expect.stringContaining(
        "gh api actions runs failed: HTTP 500 Server Error",
      ),
    });
  });
});
