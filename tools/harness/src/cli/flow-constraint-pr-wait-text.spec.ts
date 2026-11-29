import { describe, expect, it } from "vitest";
import type { HoursPercentiles, PrWait } from "../flow/index.js";
import { prWaitLines } from "./flow-constraint-pr-wait-text.js";

// The formatter imports only types, so nothing here is stubbed (ADR 0098).

const HOUR = 3_600_000;
const T0 = Date.parse("2026-11-08T00:00:00Z");
const NONE: HoursPercentiles = {
  count: 0,
  p50Hours: null,
  p75Hours: null,
  p90Hours: null,
};

/** A PR wait with nothing in it: no span, no merge, no open pull request. */
const idle: PrWait = {
  resolved: [],
  open: [],
  merged: { all: NONE, twoWay: NONE, notTwoWay: NONE },
  openPulls: { count: 0, twoWay: 0, notTwoWay: 0, oldest: null, byAge: [] },
};

describe("flow constraint: the PR wait's text (#2321)", () => {
  it("prints the row's summary, then 'none' for each group with nothing in it", () => {
    expect(prWaitLines(idle)).toEqual([
      "PR wait: resolved none; open none",
      "  Merged in the window: none",
      "  Two-way door (merged): none",
      "  Not a two-way door (merged): none",
      "  Open at the window's end: none",
    ]);
  });

  it("prints the merged hours as p50, p75 and p90, each to one decimal, and the split beside them", () => {
    const wait: PrWait = {
      ...idle,
      resolved: [
        [T0, T0 + 2 * HOUR],
        [T0, T0 + 4 * HOUR],
      ],
      merged: {
        all: { count: 2, p50Hours: 0.4, p75Hours: 1.75, p90Hours: 13.6 },
        twoWay: { count: 1, p50Hours: 0.4, p75Hours: 0.4, p90Hours: 0.4 },
        notTwoWay: { count: 1, p50Hours: 13.6, p75Hours: 13.6, p90Hours: 13.6 },
      },
    };
    const lines = prWaitLines(wait);
    expect(lines[0]).toBe("PR wait: resolved 2 spans, 6.0 h; open none");
    expect(lines[1]).toBe(
      "  Merged in the window: 2, opening to merge p50 0.4 h, p75 1.8 h, p90 13.6 h",
    );
    expect(lines[2]).toBe(
      "  Two-way door (merged): 1, p50 0.4 h, p75 0.4 h, p90 0.4 h",
    );
    expect(lines[3]).toBe(
      "  Not a two-way door (merged): 1, p50 13.6 h, p75 13.6 h, p90 13.6 h",
    );
  });

  it("names the oldest open pull request and splits the open ones into two-way doors and the rest", () => {
    const wait: PrWait = {
      ...idle,
      open: [[T0, T0 + 135 * HOUR]],
      openPulls: {
        count: 2,
        twoWay: 1,
        notTwoWay: 1,
        oldest: { number: 1965, ageHours: 135, twoWay: false },
        byAge: [
          { number: 1965, ageHours: 135, twoWay: false },
          { number: 2001, ageHours: 4, twoWay: true },
        ],
      },
    };
    expect(prWaitLines(wait).at(-1)).toBe(
      "  Open at the window's end: 2 (two-way 1, not two-way 1); oldest #1965 at 135.0 h",
    );
  });

  it("reads a figure with no value as n/a, not as zero", () => {
    const wait: PrWait = {
      ...idle,
      merged: {
        all: { count: 1, p50Hours: null, p75Hours: null, p90Hours: null },
        twoWay: NONE,
        notTwoWay: NONE,
      },
    };
    expect(prWaitLines(wait)[1]).toBe(
      "  Merged in the window: 1, opening to merge p50 n/a, p75 n/a, p90 n/a",
    );
  });
});
