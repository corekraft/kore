import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_HOST_DAYS, MIN_BASELINE_SAMPLES } from "./host-pressure.js";
import {
  DAY,
  WINDOW,
  arrangeMedian,
  run,
  sample,
} from "./host-pressure-support.js";

// The baseline is the trailing days before the window, per level: its median and spread, and whether the report's
// median is worse than it. Plain stubs, not automocks: each mocked module's real code is loaded, and charged to the
// spec's time, when it is automocked.
vi.mock("./github-waits.js", () => ({
  time: (e: LedgerEvent) => Number(e.id),
}));
vi.mock("./scope.js", () => ({
  inWindow: ([from, to]: [number, number], at: number) => at >= from && at < to,
}));
vi.mock("./wip.js", () => ({ median: vi.fn() }));
// The real fold is spread-free; this double folds the same way, so the site's result is what it passes in.
const fold = vi.hoisted(() => ({
  greatest: (values: Iterable<number>) => {
    let m = -Infinity;
    for (const v of values) {
      m = Math.max(m, v);
    }
    return m;
  },
}));
vi.mock("./fold.js", () => ({ maxOf: vi.fn(fold.greatest) }));

beforeEach(() => {
  arrangeMedian();
});

/** Samples a millisecond apart, two days before the report, with the given swaps and a load of 1. */
const baseline = (swaps: number[]) =>
  swaps.map((swap, i) => sample(2 * DAY + i, { swap, load: 1 }));

describe("hostPressure baseline", () => {
  it("is the median and population spread of the trailing days before the window, per level", () => {
    const r = run(
      [
        ...baseline([2, 4, 6]),
        // Outside the three trailing days before the window: not in the baseline.
        sample(DAY, { swap: 900, load: 1 }),
        sample(6 * DAY, { swap: 3, load: 1 }),
      ],
      WINDOW,
      3,
    );
    expect(r.levels[0]?.swap.baseline).toEqual({
      status: "ok",
      samples: 3,
      median: 4,
      spread: Math.sqrt(8 / 3),
      worsened: false,
    });
  });
});

describe("hostPressure worse than baseline", () => {
  it("flags a median above the baseline median by more than the spread", () => {
    const r = run([
      ...baseline([2, 4, 6]),
      sample(6 * DAY, { swap: 9, load: 1 }),
    ]);
    expect(r.levels[0]?.swap.baseline).toMatchObject({ worsened: true });
    expect(r.levels[0]?.load.baseline).toMatchObject({ worsened: false });
  });

  it("does not flag a median above the baseline by no more than the spread", () => {
    const r = run([
      ...baseline([2, 4, 6]),
      sample(6 * DAY, { swap: 5, load: 1 }),
    ]);
    expect(r.levels[0]?.swap.baseline).toMatchObject({ worsened: false });
  });

  it("says insufficient history when fewer than the needed baseline samples exist", () => {
    const r = run([
      ...baseline([2, 4]),
      sample(6 * DAY, { swap: 99, load: 1 }),
    ]);
    expect(r.levels[0]?.swap.baseline).toEqual({
      status: "insufficient history",
      samples: 2,
      needed: MIN_BASELINE_SAMPLES,
    });
  });

  it("compares only baseline samples of the same level", () => {
    const r = run([
      ...baseline([2, 4, 6]),
      sample(6 * DAY, { sessions: 3, swap: 99, load: 1 }),
    ]);
    expect(r.levels[0]?.swap.baseline).toMatchObject({
      status: "insufficient history",
      samples: 0,
    });
  });

  it("ends the baseline at as-of when the report has no start", () => {
    const r = run(
      [
        ...[2, 4, 6].map((swap, i) => sample(7 * DAY + i, { swap, load: 1 })),
        sample(9 * DAY, { swap: 50, load: 1 }),
      ],
      [-Infinity, Infinity],
    );
    // The baseline covers the five days before as-of, so it holds every sample here.
    expect(r.levels[0]?.swap.baseline).toMatchObject({ samples: 4 });
  });

  it("defaults to several trailing days", () => {
    expect(DEFAULT_HOST_DAYS).toBe(7);
    expect(MIN_BASELINE_SAMPLES).toBe(3);
  });
});
