import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { maxOf } from "./fold.js";
import { DAY, arrangeMedian, run, sample } from "./host-pressure-support.js";

// The peak is taken through maxOf, and a large report is grouped in one pass. Plain stubs, not automocks: each mocked
// module's real code is loaded, and charged to the spec's time, when it is automocked.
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

describe("hostPressure peak through maxOf", () => {
  it("takes the peak of a level's readings through maxOf and reports what maxOf returns", () => {
    const r = run([
      sample(6 * DAY, { swap: 1 }),
      sample(7 * DAY, { swap: 5 }),
      sample(8 * DAY, { swap: 3 }),
    ]);
    expect(maxOf).toHaveBeenCalledWith([1, 5, 3]);
    expect(r.levels[0]?.swap).toMatchObject({ peak: 5 });
  });
});

describe("hostPressure over 30k samples on one level", () => {
  // Copying the list on each append is quadratic: 30k appends take about 5 s, so this fails at
  // its 2000 ms timeout there, and takes milliseconds appending in place.
  it("groups 30k samples under one level, in one pass and without copying the level's list", () => {
    const r = run(
      Array<LedgerEvent>(30_000).fill(sample(6 * DAY, { sessions: 1 })),
    );
    expect(r.levels.map((l) => [l.sessions, l.samples])).toEqual([[1, 30_000]]);
  }, 2000);
});
