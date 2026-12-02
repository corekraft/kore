import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { ideaSharesIn } from "./cost-waiting-shares-ideas.js";
import { agentSharesIn } from "./cost-waiting-shares-agents.js";
import { mergedSharesIn } from "./cost-waiting-shares-merged.js";
import { ceilingSharesIn } from "./cost-waiting-ceiling-shares.js";
import { maxOf } from "./fold.js";
import type { MergedChangeFigure } from "./cost-waiting-types.js";

// Everything outside the unit is mocked: each level's shares. The event time is mocked too: an
// event's occurredAt is its time in milliseconds.
vi.mock("./cost-waiting-shares-agents.js", () => ({ agentSharesIn: vi.fn() }));
vi.mock("./cost-waiting-shares-merged.js", () => ({ mergedSharesIn: vi.fn() }));
vi.mock("./cost-waiting-shares-ideas.js", () => ({ ideaSharesIn: vi.fn() }));
vi.mock("./github-waits.js", () => ({
  time: (event: LedgerEvent) => Number(event.occurredAt),
}));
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

const DAY = 86_400_000;
const AGENTS = { label: "agents" } as never;
const MERGED = { label: "merged" } as never;
const IDEAS = { label: "ideas" } as never;
const OPTIONS = { prices: {}, minimum: 2, weeklyTokenCeiling: 500 };
const CHANGES = [{ number: 1 }] as MergedChangeFigure[];
const at = (ms: number) => ({ occurredAt: String(ms) }) as LedgerEvent;

beforeEach(() => {
  vi.mocked(agentSharesIn).mockReturnValue(AGENTS);
  vi.mocked(mergedSharesIn).mockReturnValue(MERGED);
  vi.mocked(ideaSharesIn).mockReturnValue(IDEAS);
});

describe("the shares of the weekly ceiling: the latest event through maxOf", () => {
  it("ends the 7 days at what maxOf returns for the events' times when the window and as-of have no end, never spreading them", () => {
    vi.mocked(maxOf).mockReturnValueOnce(30 * DAY);
    const events = [at(10 * DAY), at(20 * DAY), at(DAY)];
    ceilingSharesIn(events, [0, Infinity], { prices: {}, minimum: 2 }, CHANGES);
    expect(maxOf).toHaveBeenCalledWith([10 * DAY, 20 * DAY, DAY]);
    expect(agentSharesIn).toHaveBeenCalledWith(events, [23 * DAY, 30 * DAY], {
      prices: {},
      minimum: 2,
    });
  });
});

describe("the shares of the weekly ceiling at each level", () => {
  it("states the ceiling and the three levels, the agents read over the 7 days ending where the window ends", () => {
    const events = [at(1)];
    const window: [number, number] = [10 * DAY, 20 * DAY];

    const shares = ceilingSharesIn(events, window, OPTIONS, CHANGES);

    expect(shares).toEqual({
      ceiling: 500,
      agents: AGENTS,
      mergedChanges: MERGED,
      ideas: IDEAS,
    });
    expect(agentSharesIn).toHaveBeenCalledWith(
      events,
      [13 * DAY, 20 * DAY],
      OPTIONS,
    );
    expect(mergedSharesIn).toHaveBeenCalledWith(
      events,
      window,
      OPTIONS,
      CHANGES,
    );
    expect(ideaSharesIn).toHaveBeenCalledWith(events, window, OPTIONS);
  });

  it("ends the 7 days at as-of when the window has no end", () => {
    const window: [number, number] = [0, Infinity];

    ceilingSharesIn(
      [at(1)],
      window,
      { ...OPTIONS, asOf: new Date(30 * DAY) },
      CHANGES,
    );

    expect(agentSharesIn).toHaveBeenCalledWith(
      expect.anything(),
      [23 * DAY, 30 * DAY],
      expect.anything(),
    );
  });

  it("ends the 7 days at the latest event when the window has no end and no as-of is given", () => {
    const window: [number, number] = [0, Infinity];

    ceilingSharesIn(
      [at(2 * DAY), at(9 * DAY), at(5 * DAY)],
      window,
      OPTIONS,
      CHANGES,
    );

    expect(agentSharesIn).toHaveBeenCalledWith(
      expect.anything(),
      [2 * DAY, 9 * DAY],
      expect.anything(),
    );
  });

  it("states the ceiling as not set, never zero, when the config names none", () => {
    const shares = ceilingSharesIn(
      [],
      [0, DAY],
      { ...OPTIONS, weeklyTokenCeiling: undefined },
      CHANGES,
    );

    expect(shares.ceiling).toBe("not set");
  });
});
