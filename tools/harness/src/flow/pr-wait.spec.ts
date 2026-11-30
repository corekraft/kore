import { describe, expect, it } from "vitest";
import { prWaitOf, TWO_WAY_PATTERNS, type PrWaitPull } from "./pr-wait.js";

// The PR wait is one pure unit that imports nothing with behaviour, so nothing here is stubbed (ADR 0098).

const HOUR = 3_600_000;
const T0 = Date.parse("2026-11-08T00:00:00Z");
const WINDOW: [number, number] = [T0, T0 + 100 * HOUR];
const ASOF = new Date(T0 + 100 * HOUR);

/** The instant the given number of hours after the window's start. */
const at = (hours: number): Date => new Date(T0 + hours * HOUR);

/** A merged pull request, opened and merged at the given hours into the window. */
function merged(
  number: number,
  opened: number,
  mergedHours: number,
  safetyPattern?: string,
): PrWaitPull {
  return {
    number,
    createdAt: at(opened),
    closedAt: at(mergedHours),
    mergedAt: at(mergedHours),
    ...(safetyPattern === undefined ? {} : { safetyPattern }),
  };
}

/** A pull request still open, opened at the given hours into the window. */
function open(
  number: number,
  opened: number,
  safetyPattern?: string,
): PrWaitPull {
  return {
    number,
    createdAt: at(opened),
    ...(safetyPattern === undefined ? {} : { safetyPattern }),
  };
}

describe("PR wait: the percentiles of the hours from opening to merge", () => {
  it("reads the nearest-rank p50, p75 and p90 over the merged pull requests in the window", () => {
    const pulls = Array.from({ length: 10 }, (_, index) =>
      merged(index + 1, 10, 10 + (index + 1)),
    );
    const wait = prWaitOf(pulls, WINDOW, ASOF);
    expect(wait.merged.all).toEqual({
      count: 10,
      p50Hours: 5,
      p75Hours: 8,
      p90Hours: 9,
    });
  });

  it("counts the whole time from opening to merge, not only the part inside the window", () => {
    const wait = prWaitOf([merged(1, -10, 5)], WINDOW, ASOF);
    expect(wait.merged.all.p50Hours).toBe(15);
  });

  it("reads no figure for a merge outside the window, or closed without merging, and no span for one", () => {
    const wait = prWaitOf(
      [merged(1, -5, -1), { number: 2, createdAt: at(10), closedAt: at(20) }],
      WINDOW,
      ASOF,
    );
    expect(wait.merged.all.count).toBe(0);
    expect(wait.resolved).toEqual([]);
    expect(wait.openPulls.count).toBe(0);
  });
});

describe("PR wait: the two-way door split and the merges after as-of", () => {
  it("reads each pattern's group apart: a two-way door from the rest, and an undeclared pattern as not two-way", () => {
    const pulls = [
      merged(1, 10, 12, "no-behaviour-change"),
      merged(2, 10, 16, "branch-by-abstraction"),
      merged(3, 10, 20),
    ];
    const wait = prWaitOf(pulls, WINDOW, ASOF);
    expect(wait.merged.twoWay).toEqual({
      count: 1,
      p50Hours: 2,
      p75Hours: 2,
      p90Hours: 2,
    });
    expect(wait.merged.notTwoWay).toEqual({
      count: 2,
      p50Hours: 6,
      p75Hours: 10,
      p90Hours: 10,
    });
  });

  it("counts each of the four auto-merging patterns as a two-way door", () => {
    expect([...TWO_WAY_PATTERNS].sort()).toEqual([
      "dark-launched",
      "expand-contract",
      "feature-flagged",
      "no-behaviour-change",
    ]);
    for (const pattern of TWO_WAY_PATTERNS) {
      const wait = prWaitOf([merged(1, 10, 11, pattern)], WINDOW, ASOF);
      expect(wait.merged.twoWay.count).toBe(1);
      expect(wait.merged.notTwoWay.count).toBe(0);
    }
  });

  it("leaves out a merge after as-of, which counts as open at as-of instead", () => {
    const wait = prWaitOf([merged(1, 10, 60)], [T0, T0 + 100 * HOUR], at(50));
    expect(wait.merged.all.count).toBe(0);
    expect(wait.openPulls.count).toBe(1);
    expect(wait.openPulls.byAge).toEqual([
      { number: 1, ageHours: 40, twoWay: false },
    ]);
  });
});

describe("PR wait: the spans of the row", () => {
  it("reads every figure as null, with no span, when no pull request is in the window", () => {
    const wait = prWaitOf([], WINDOW, ASOF);
    expect(wait.merged.all).toEqual({
      count: 0,
      p50Hours: null,
      p75Hours: null,
      p90Hours: null,
    });
    expect(wait.openPulls).toEqual({
      count: 0,
      twoWay: 0,
      notTwoWay: 0,
      oldest: null,
      byAge: [],
    });
    expect(wait.resolved).toEqual([]);
    expect(wait.open).toEqual([]);
  });

  it("clips a merged span to the window's start, and runs an open span to the window's end", () => {
    const wait = prWaitOf([merged(1, -5, 2), open(2, -5)], WINDOW, ASOF);
    expect(wait.resolved).toEqual([[WINDOW[0], at(2).getTime()]]);
    expect(wait.open).toEqual([[WINDOW[0], WINDOW[1]]]);
  });
});

describe("PR wait: the open pull requests by age", () => {
  it("names the oldest open pull request and lists them oldest first, aged to the window's end", () => {
    const wait = prWaitOf(
      [open(1, -20), open(2, 40), open(3, 90)],
      WINDOW,
      ASOF,
    );
    expect(wait.openPulls.count).toBe(3);
    expect(wait.openPulls.oldest).toEqual({
      number: 1,
      ageHours: 120,
      twoWay: false,
    });
    expect(wait.openPulls.byAge.map((pull) => pull.number)).toEqual([1, 2, 3]);
    expect(wait.openPulls.byAge.map((pull) => pull.ageHours)).toEqual([
      120, 60, 10,
    ]);
  });

  it("leaves out an open pull request created after the window's end", () => {
    const wait = prWaitOf([open(4, 101)], WINDOW, ASOF);
    expect(wait.openPulls.count).toBe(0);
    expect(wait.open).toEqual([]);
  });

  it("splits the open pull requests into two-way doors and the rest", () => {
    const wait = prWaitOf(
      [open(1, 10, "feature-flagged"), open(2, 20)],
      WINDOW,
      ASOF,
    );
    expect(wait.openPulls.twoWay).toBe(1);
    expect(wait.openPulls.notTwoWay).toBe(1);
    expect(wait.openPulls.byAge).toEqual([
      { number: 1, ageHours: 90, twoWay: true },
      { number: 2, ageHours: 80, twoWay: false },
    ]);
  });
});
