import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import {
  DAY,
  GIB,
  WINDOW,
  arrangeMedian,
  run,
  sample,
} from "./host-pressure-support.js";

// Plain stubs, not automocks: each mocked module's real code is loaded, and charged to the spec's time, when it is automocked.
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

describe("hostPressure by session count", () => {
  it("is the median and peak swap and load of the samples at each live-session count", () => {
    const r = run([
      sample(6 * DAY, { sessions: 1, swap: 1 * GIB, load: 2 }),
      sample(7 * DAY, { sessions: 1, swap: 3 * GIB, load: 4 }),
      sample(8 * DAY, { sessions: 1, swap: 8 * GIB, load: 3 }),
      sample(9 * DAY, { sessions: 3, swap: 6 * GIB, load: 9 }),
    ]);
    expect(r.samples).toBe(4);
    expect(r.levels.map((l) => [l.sessions, l.samples])).toEqual([
      [1, 3],
      [3, 1],
    ]);
    expect(r.levels[0]?.swap).toMatchObject({ median: 3 * GIB, peak: 8 * GIB });
    expect(r.levels[0]?.load).toMatchObject({ median: 3, peak: 4 });
    expect(r.levels[1]?.swap).toMatchObject({ median: 6 * GIB, peak: 6 * GIB });
  });

  it("leaves a reading out of its median and peak when the host gave none, rather than counting a zero", () => {
    const r = run([
      sample(6 * DAY, { swap: 2 * GIB, load: 1 }),
      sample(7 * DAY, { load: 3 }),
    ]);
    expect(r.levels[0]?.samples).toBe(2);
    expect(r.levels[0]?.swap).toMatchObject({ median: 2 * GIB, peak: 2 * GIB });
    expect(r.levels[0]?.load).toMatchObject({ median: 2, peak: 3 });
  });

  it("reports a null median and peak when no sample at a level read that field", () => {
    const r = run([sample(6 * DAY, { load: 1 })]);
    expect(r.levels[0]?.swap).toMatchObject({ median: null, peak: null });
  });

  it("orders levels by session count, then loop-only before platform-up", () => {
    const r = run([
      sample(6 * DAY, { sessions: 3, platform: false }),
      sample(6 * DAY + 1, { sessions: 1, platform: true }),
      sample(6 * DAY + 2, { sessions: 1, platform: false }),
    ]);
    expect(r.levels.map((l) => [l.sessions, l.platform])).toEqual([
      [1, false],
      [1, true],
      [3, false],
    ]);
  });
});

describe("hostPressure platform split", () => {
  it("keeps samples taken with the platform up apart from loop-only samples at the same count", () => {
    const r = run([
      sample(6 * DAY, { sessions: 2, platform: false, swap: 1 * GIB }),
      sample(7 * DAY, { sessions: 2, platform: true, swap: 7 * GIB }),
    ]);
    expect(r.levels).toHaveLength(2);
    expect(r.levels[0]).toMatchObject({ platform: false, samples: 1 });
    expect(r.levels[0]?.swap.peak).toBe(1 * GIB);
    expect(r.levels[1]).toMatchObject({ platform: true, samples: 1 });
    expect(r.levels[1]?.swap.peak).toBe(7 * GIB);
  });
});

describe("hostPressure empty window", () => {
  it("has no samples and no levels, not zeros, when none fall in the window", () => {
    const r = run([sample(DAY, { swap: 5 })]);
    expect(r).toEqual({ trailingDays: 5, samples: 0, levels: [] });
  });

  it("ignores events of other kinds", () => {
    const r = run([{ ...sample(6 * DAY), kind: "session.start" }]);
    expect(r.samples).toBe(0);
  });

  it("states the trailing days it was given in its JSON shape", () => {
    const r = run(
      [sample(6 * DAY, { sessions: 2, platform: true, swap: 5, load: 1 })],
      WINDOW,
      3,
    );
    expect(r).toEqual({
      trailingDays: 3,
      samples: 1,
      levels: [
        {
          sessions: 2,
          platform: true,
          samples: 1,
          swap: {
            median: 5,
            peak: 5,
            baseline: { status: "insufficient history", samples: 0, needed: 3 },
          },
          load: {
            median: 1,
            peak: 1,
            baseline: { status: "insufficient history", samples: 0, needed: 3 },
          },
        },
      ],
    });
  });
});
