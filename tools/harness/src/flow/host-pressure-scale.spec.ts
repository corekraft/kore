import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { maxOf } from "./fold.js";
import { DAY, arrangeMedian, run, sample } from "./host-pressure-support.js";

vi.mock("./github-waits.js", () => ({
  time: (e: LedgerEvent) => Number(e.id),
}));
vi.mock("./scope.js", () => ({
  inWindow: ([from, to]: [number, number], at: number) => at >= from && at < to,
}));
vi.mock("./wip.js", () => ({ median: vi.fn() }));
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
  it("groups 30k samples under one level, in one pass and without copying the level's list", () => {
    const r = run(
      Array<LedgerEvent>(30_000).fill(sample(6 * DAY, { sessions: 1 })),
    );
    expect(r.levels.map((l) => [l.sessions, l.samples])).toEqual([[1, 30_000]]);
  }, 2000);
});
