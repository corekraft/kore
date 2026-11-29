import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeRunner } from "./ledger-support.js";
import {
  listAnswer,
  readyIssue,
  readySearch,
  type ReadyGh,
} from "./github-poll-ready-support.js";
import { asRecord, count, json, list, when, type Raw } from "./github-gh.js";
import { BudgetSpent } from "./github-rate.js";
import { readyEvents } from "./github-poll-ready.js";

// A factory, not an automock: an automock loads the real module, which the budget charges to each test.
vi.mock("./github-gh.js", () => ({
  asRecord: vi.fn(),
  count: vi.fn(),
  json: vi.fn(),
  list: vi.fn(),
  when: vi.fn(),
}));

const REPO = "corekraft/kore";

/** The helpers, stubbed to what they promise: records, present times and whole counts. */
beforeEach(() => {
  vi.mocked(asRecord).mockImplementation((value): Raw =>
    typeof value === "object" && value !== null
      ? Object.fromEntries(Object.entries(value))
      : {},
  );
  vi.mocked(when).mockImplementation((value) =>
    typeof value === "string" ? value : undefined,
  );
  vi.mocked(count).mockImplementation((value) =>
    typeof value === "number" && Number.isSafeInteger(value) && value >= 1
      ? value
      : undefined,
  );
});

/** The search and listing doubles answering what `gh` would for `gh`. */
function setup(gh: ReadyGh) {
  const runner = fakeRunner();
  const refresh = vi.fn(() => Promise.resolve());
  vi.mocked(json).mockReset();
  vi.mocked(json).mockResolvedValue(gh.search ?? readySearch([]));
  vi.mocked(list).mockImplementation(listAnswer(gh));
  return { runner, refresh };
}

/** The listings that were read, by what each read. */
const reads = (what: string) =>
  vi.mocked(list).mock.calls.filter((c) => c[1].endsWith(what));

/**
 * One read over `numbers`, each ready and unblocked with an empty timeline, resuming after `after`.
 * The search and the listings share `calls` gh calls, and the next is refused with BudgetSpent as
 * the ready share of the poll's budget refuses it; no limit when `calls` is unset.
 */
function rotating(numbers: number[], after?: number, calls = Infinity) {
  const { runner, refresh } = setup({
    search: readySearch(numbers.map((n) => readyIssue(n))),
    timeline: [[]],
  });
  let left = calls;
  const charge = () => {
    if (left === 0) {
      throw new BudgetSpent("ready", calls);
    }
    left -= 1;
  };
  const search = vi.mocked(json).getMockImplementation();
  const listing = vi.mocked(list).getMockImplementation();
  vi.mocked(json).mockImplementation(async (...args) => {
    charge();
    return search?.(...args);
  });
  vi.mocked(list).mockImplementation(async (...args) => {
    charge();
    return (await listing?.(...args)) ?? [];
  });
  return () => readyEvents(runner, refresh, REPO, after);
}

/** The issues whose timeline was read, in order. */
const timelinesRead = () =>
  reads("timeline").map((c) => Number(/issue (\d+)/.exec(c[1])?.[1]));

/** The readiness of issue `n` with nothing on its timeline: it is ready since it opened. */
const createdReady = (n: number) => ({
  id: `github:issue.ready:${n}:created`,
  source: "github",
  kind: "issue.ready",
  occurredAt: "2026-01-05T00:00:00Z",
  number: n,
});

describe("readyEvents: one lap in steps, under the ready share of the budget (#2517)", () => {
  beforeEach(() => {
    vi.mocked(list).mockReset();
  });

  it("reads every issue once, lowest number first, and finishes the lap when its share holds it", async () => {
    const read = rotating([9, 3, 5]);

    expect(await read()).toEqual({
      events: [createdReady(3), createdReady(5), createdReady(9)],
    });
    expect(timelinesRead()).toEqual([3, 5, 9]);
  });

  it("resumes after the last issue the lap finished, and wraps round to it, at most one lap", async () => {
    const read = rotating([3, 5, 9, 12], 5);

    expect(await read()).toEqual({
      events: [9, 12, 3, 5].map(createdReady),
    });
    expect(timelinesRead()).toEqual([9, 12, 3, 5]);
  });

  it("stops when its share is spent, keeps the issues it finished, and names where the next poll resumes", async () => {
    // The search, then the timeline and blockers of #1 and #2; #3's timeline is refused.
    const read = rotating([1, 2, 3, 4], undefined, 5);

    expect(await read()).toEqual({
      events: [createdReady(1), createdReady(2)],
      resume: 2,
      warning:
        "The ready pass spent its share of the poll's gh request budget (5 calls) after 2 of 4 unblocked ready-for-agent issues. The next poll resumes after #2, so each issue's readiness is read once a lap of a few polls.",
    });
    // The unfinished issue's blockers are never read, and nothing of it is kept.
    expect(reads("blockers")).toHaveLength(2);
  });

  it("keeps the old resume point when the share runs out before its search finishes", async () => {
    const read = rotating([1, 2], 7, 0);

    expect(await read()).toEqual({
      events: [],
      resume: 7,
      warning:
        "The ready pass spent its share of the poll's gh request budget (0 calls) before its search of the ready-for-agent issues finished. The next poll resumes after #7, so each issue's readiness is read once a lap of a few polls.",
    });
    expect(reads("timeline")).toHaveLength(0);
  });

  it("starts the lap again next poll when the share ran out before any issue finished", async () => {
    const read = rotating([1, 2], undefined, 1);

    const got = await read();
    expect(got).toEqual({
      events: [],
      warning: expect.stringContaining(
        "after 0 of 2 unblocked ready-for-agent issues. The next poll starts the lap again",
      ) as unknown,
    });
  });

  it("covers a backlog larger than one share in two polls, with no gap and no duplicates", async () => {
    // A share of five calls holds the search and two issues.
    const first = await rotating([1, 2, 3, 4], undefined, 5)();
    if (typeof first === "string") {
      throw new Error(first);
    }
    const second = await rotating([1, 2, 3, 4], first.resume, 5)();
    if (typeof second === "string") {
      throw new Error(second);
    }

    expect(first.resume).toBe(2);
    expect([...first.events, ...second.events]).toEqual(
      [1, 2, 3, 4].map(createdReady),
    );
  });

  it("passes any other failure on, since only a spent share is a planned stop", async () => {
    const read = rotating([1]);
    vi.mocked(list).mockRejectedValue(new Error("boom"));

    await expect(read()).rejects.toThrow("boom");
  });
});
