import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { ideaSpanSeconds } from "./cost-waiting-shares-span.js";
import { maxOf, minOf } from "./fold.js";

// The event time is mocked: an event's occurredAt is its time in milliseconds.
vi.mock("./github-waits.js", () => ({
  time: (event: LedgerEvent) => Number(event.occurredAt),
}));

const event = (idea: string | undefined, at: number): LedgerEvent =>
  ({ kind: "session.launch", occurredAt: String(at), idea }) as LedgerEvent;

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

describe("an idea's span through minOf and maxOf", () => {
  it("folds the idea's times through minOf and maxOf, never spreading them, and measures the span from what they return", () => {
    vi.mocked(minOf).mockReturnValueOnce(4_000);
    vi.mocked(maxOf).mockReturnValueOnce(10_000);
    const own = [event("7", 5_000), event("7", 1_000)];
    expect(ideaSpanSeconds(own)).toBe(6);
    expect(minOf).toHaveBeenCalledWith([5_000, 1_000]);
    expect(maxOf).toHaveBeenCalledWith([5_000, 1_000]);
  });
});

describe("an idea's span: its first event to its last (#2753)", () => {
  // The caller hands the span the idea's own events, grouped once, so it never filters the list.
  const own = [event("7", 5_000), event("7", 65_000), event("7", 125_000)];

  it("is the seconds from the idea's first event to its last among the events it is given", () => {
    expect(ideaSpanSeconds(own)).toBe(120);
  });

  it("is zero seconds for an idea with one event, a span and not a missing one", () => {
    expect(ideaSpanSeconds([event("9", 4_000)])).toBe(0);
  });

  it("is null, never zero, for an idea with no events", () => {
    expect(ideaSpanSeconds([])).toBeNull();
  });
});
