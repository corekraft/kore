import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import * as attributionMeasure from "./attribution-measure.js";
import { DEFAULT_COST, costMetrics } from "./cost.js";
import { friction, reworkMetrics } from "./friction.js";
import * as outcomes from "./outcomes.js";
import { firstTime, time } from "./github-waits.js";
import * as ideaMetricsModule from "./idea-metrics.js";
import { frictionMetrics, ideaMetrics } from "./idea-metrics.js";
import { retroProposalsDropped } from "./retro-dropped.js";
import { categoryReport } from "./send-back-categories.js";
import { maxOf } from "./fold.js";
import { inWindow, type Span } from "./scope.js";
import { median } from "./wip.js";

vi.mock("./send-back-categories.js");

const T0 = Date.parse("2026-01-02T00:00:00.000Z");

let seq = 0;

/** A ledger event `seconds` after T0; the source is claude unless the fields name one. */
function at(
  seconds: number,
  kind: Kind,
  fields: Partial<LedgerEvent> = {},
): LedgerEvent {
  seq += 1;
  const occurredAt = new Date(T0 + seconds * 1000).toISOString();
  return {
    schema: 1,
    id: `e${seq}`,
    source: "claude",
    kind,
    occurredAt,
    recordedAt: occurredAt,
    ...fields,
  };
}

vi.mock("./attribution-measure.js");
vi.mock("./cost.js");
vi.mock("./friction.js");
vi.mock("./outcomes.js");
vi.mock("./retro-dropped.js");
// A plain stub for time, not a spy: a spy records every call, and the 600k case reads each event's time.
vi.mock("./github-waits.js", () => ({
  time: (e: LedgerEvent) => Date.parse(e.occurredAt),
  firstTime: vi.fn(),
}));
// The real fold is spread-free; this double folds the same way, so the site's result is what it passes in.
const fold = vi.hoisted(() => ({
  least: (values: Iterable<number>) => {
    let m = Infinity;
    for (const v of values) {
      m = Math.min(m, v);
    }
    return m;
  },
  greatest: (values: Iterable<number>) => {
    let m = -Infinity;
    for (const v of values) {
      m = Math.max(m, v);
    }
    return m;
  },
}));
vi.mock("./fold.js", () => ({
  minOf: vi.fn(fold.least),
  maxOf: vi.fn(fold.greatest),
}));
vi.mock("./scope.js");
vi.mock("./wip.js");

const WINDOW: Span = [T0, T0 + 1_000_000];

beforeEach(() => {
  vi.mocked(firstTime).mockImplementation((events, match) => {
    let least: number | undefined;
    for (const e of events) {
      if (match(e)) {
        const when = time(e);
        least = least === undefined || when < least ? when : least;
      }
    }
    return least;
  });
  vi.mocked(inWindow).mockImplementation(
    (window: Span, when: number) => when >= window[0] && when < window[1],
  );
  vi.mocked(median).mockReturnValue(42);
  vi.mocked(costMetrics).mockReturnValue({
    trailingIdeas: 5,
    tokensPerIdea: {
      status: "insufficient history",
      closedIdeas: 0,
      needed: 6,
    },
    sessionsPerIdea: {
      status: "insufficient history",
      closedIdeas: 0,
      needed: 6,
    },
  });
});

/** An idea's events: opened at `first`, closed at `closedAt` (omitted when still open). */
function idea(
  n: number,
  first: number,
  closedAt?: number,
): [string, LedgerEvent[]] {
  const events = [at(first, "issue.opened", { number: n, idea: `#${n}` })];
  if (closedAt !== undefined) {
    events.push(at(closedAt, "issue.closed", { number: n, idea: `#${n}` }));
  }
  return [`#${n}`, events];
}

describe("ideaMetrics lead time", () => {
  it("measures each closed idea from its first event to its close, in seconds", () => {
    const { leadTime } = ideaMetrics(new Map([idea(2, 0, 100)]), WINDOW);
    expect(leadTime.ideas).toEqual([{ idea: "#2", seconds: 100 }]);
  });

  it("leaves out an idea still open, and one that closed outside the window", () => {
    const byIdea = new Map([idea(1, 0), idea(2, 0, 2_000_000), idea(3, 0, 50)]);
    const { leadTime } = ideaMetrics(byIdea, WINDOW);
    expect(leadTime.ideas).toEqual([{ idea: "#3", seconds: 50 }]);
    expect(vi.mocked(inWindow)).toHaveBeenCalledWith(
      WINDOW,
      T0 + 2_000_000_000,
    );
  });

  it("orders the ideas by number, so #9 comes before #10", () => {
    const byIdea = new Map([idea(10, 0, 30), idea(9, 0, 20)]);
    const { leadTime } = ideaMetrics(byIdea, WINDOW);
    expect(leadTime.ideas.map((i) => i.idea)).toEqual(["#9", "#10"]);
  });

  it("gives the median of the ideas' seconds, and their maximum", () => {
    const byIdea = new Map([idea(1, 0, 10), idea(2, 0, 40), idea(3, 0, 20)]);
    const { leadTime } = ideaMetrics(byIdea, WINDOW);
    expect(median).toHaveBeenCalledWith([10, 40, 20]);
    expect(leadTime).toMatchObject({ medianSeconds: 42, maxSeconds: 40 });
  });

  it("has no maximum when no idea has an outcome", () => {
    const { leadTime } = ideaMetrics(new Map([idea(1, 0)]), WINDOW);
    expect(median).toHaveBeenCalledWith([]);
    expect(leadTime).toEqual({
      ideas: [],
      medianSeconds: 42,
      maxSeconds: null,
    });
  });

  it("takes the maximum of the ideas' seconds through maxOf, and reports what maxOf returns", () => {
    const byIdea = new Map([idea(1, 0, 10), idea(2, 0, 40), idea(3, 0, 20)]);
    const { leadTime } = ideaMetrics(byIdea, WINDOW);
    expect(maxOf).toHaveBeenCalledWith([10, 40, 20]);
    expect(leadTime.maxSeconds).toBe(40);
  });

  it("measures one idea of 600k events from its first event, without spreading them into arguments", () => {
    const own = [
      at(0, "issue.opened", { number: 1, idea: "#1" }),
      ...Array<LedgerEvent>(599_998).fill(at(5, "tool.end", { idea: "#1" })),
      at(100, "issue.closed", { number: 1, idea: "#1" }),
    ];
    const { leadTime } = ideaMetrics(new Map([["#1", own]]), WINDOW);
    expect(leadTime.ideas).toEqual([{ idea: "#1", seconds: 100 }]);
  });
});

describe("ideaMetrics cost", () => {
  it("returns the cost metrics the cost module computed over the same ideas and window", () => {
    const byIdea = new Map([idea(1, 0, 10)]);
    const { metrics } = ideaMetrics(byIdea, WINDOW);
    expect(vi.mocked(costMetrics).mock.calls).toEqual([
      [byIdea, WINDOW, DEFAULT_COST],
    ]);
    expect(metrics).toBe(vi.mocked(costMetrics).mock.results[0]?.value);
  });

  it("overrides only the cost options the caller names", () => {
    ideaMetrics(new Map(), WINDOW, { trailingIdeas: 2 });
    expect(vi.mocked(costMetrics).mock.calls).toEqual([
      [new Map(), WINDOW, { ...DEFAULT_COST, trailingIdeas: 2 }],
    ]);
  });
});

describe("frictionMetrics", () => {
  it("measures rework over the ideas and friction over every named event, in the window", () => {
    const byIdea = new Map([["#1", [at(1, "send-back", { number: 3 })]]]);
    const named = [at(1, "kore.retry", { label: "up" })];
    const rework = { trailingIdeas: 2 } as ReturnType<typeof reworkMetrics>;
    const found = { total: 1 } as ReturnType<typeof friction>;
    const categories = { perPrHead: {}, perMergedChange: {} } as ReturnType<
      typeof categoryReport
    >;
    vi.mocked(reworkMetrics).mockReturnValue(rework);
    vi.mocked(friction).mockReturnValue(found);
    vi.mocked(retroProposalsDropped).mockReturnValue(4);
    vi.mocked(categoryReport).mockReturnValue(categories);
    expect(
      frictionMetrics(named, byIdea, WINDOW, {
        trailingIdeas: 2,
        minCategorisedSendBacks: 9,
      }),
    ).toEqual({
      rework,
      friction: found,
      retroProposalsDropped: 4,
      sendBackCategories: categories,
    });
    expect(retroProposalsDropped).toHaveBeenCalledWith(named, WINDOW);
    expect(reworkMetrics).toHaveBeenCalledWith(byIdea, WINDOW, 2);
    expect(friction).toHaveBeenCalledWith(named, WINDOW);
    expect(categoryReport).toHaveBeenCalledWith(named, byIdea, WINDOW, 9);
  });
});

describe("frictionMetrics: cost settings left out", () => {
  it("reads the trailing window and the categorised send-back minimum from the defaults", () => {
    frictionMetrics([], new Map(), WINDOW);

    expect(reworkMetrics).toHaveBeenCalledWith(new Map(), WINDOW, undefined);
    expect(categoryReport).toHaveBeenCalledWith(
      [],
      new Map(),
      WINDOW,
      DEFAULT_COST.minCategorisedSendBacks,
    );
  });
});

describe("idea-metrics re-exports", () => {
  it("passes the outcome and attribution helpers through unchanged", () => {
    expect(ideaMetricsModule.outcomes).toBe(outcomes.outcomes);
    expect(ideaMetricsModule.guardBlocks).toBe(outcomes.guardBlocks);
    expect(ideaMetricsModule.measureAttribution).toBe(
      attributionMeasure.measureAttribution,
    );
    expect(ideaMetricsModule.COST_KINDS).toBe(attributionMeasure.COST_KINDS);
  });
});
