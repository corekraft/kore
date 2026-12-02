import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { reReviewRates } from "./re-review-rates.js";

const ALL: [number, number] = [-Infinity, Infinity];

function review(
  seconds: number,
  number: number,
  label: string,
  findings?: number,
): LedgerEvent {
  const at = new Date(seconds * 1000).toISOString();
  return {
    schema: 1,
    id: `${number}-${seconds}-${label}`,
    source: "claude",
    kind: "review.run",
    occurredAt: at,
    recordedAt: at,
    number,
    label,
    ...(findings === undefined ? {} : { findings }),
  } satisfies LedgerEvent;
}

/** A first review of a PR at head aaaaaaaa that found one violation, ending at second 10. */
const FIRST = (n: number) => [
  review(1, n, "started:aaaaaaaa"),
  review(10, n, "posted:aaaaaaaa", 1),
];

describe("reReviewRates splits the re-review finding rate by delta and full", () => {
  it("counts a re-review that found something, by the kind its start event names", () => {
    const rates = reReviewRates(
      [
        ...FIRST(1),
        review(20, 1, "started:bbbbbbbb:delta:aaaaaaaa"),
        review(30, 1, "posted:bbbbbbbb", 2),
        ...FIRST(2),
        review(20, 2, "started:bbbbbbbb"),
        review(30, 2, "posted:bbbbbbbb", 0),
      ],
      ALL,
    );
    expect(rates.delta).toEqual({ reviews: 1, withFindings: 1, rate: 1 });
    expect(rates.full).toEqual({ reviews: 1, withFindings: 0, rate: 0 });
  });

  it("does not count a first review as a re-review", () => {
    const rates = reReviewRates(FIRST(1), ALL);
    expect(rates.full.reviews).toBe(0);
    expect(rates.delta.reviews).toBe(0);
  });

  it("reads an unchanged verdict as the outcome of its head's review", () => {
    const rates = reReviewRates(
      [
        ...FIRST(1),
        review(20, 1, "started:bbbbbbbb:delta:aaaaaaaa"),
        review(30, 1, "unchanged:bbbbbbbb", 0),
      ],
      ALL,
    );
    expect(rates.delta).toEqual({ reviews: 1, withFindings: 0, rate: 0 });
  });

  it("leaves out a re-review with no verdict for its head, a discarded rerun or a failure", () => {
    const rates = reReviewRates(
      [
        ...FIRST(1),
        review(20, 1, "started:bbbbbbbb"),
        review(25, 1, "rerun:bbbbbbbb"),
      ],
      ALL,
    );
    expect(rates.full.reviews).toBe(0);
    expect(rates.full.rate).toBeNull();
  });
});

describe("reReviewRates reads the rate over the right reviews", () => {
  it("reads the rate to four places over several re-reviews", () => {
    const events = [1, 2, 3].flatMap((n) => [
      ...FIRST(n),
      review(20, n, "started:bbbbbbbb:delta:aaaaaaaa"),
      review(30, n, "posted:bbbbbbbb", n === 1 ? 1 : 0),
    ]);
    expect(reReviewRates(events, ALL).delta).toEqual({
      reviews: 3,
      withFindings: 1,
      rate: 0.3333,
    });
  });

  it("counts only re-reviews started inside the window", () => {
    const events = [
      ...FIRST(1),
      review(20, 1, "started:bbbbbbbb:delta:aaaaaaaa"),
      review(30, 1, "posted:bbbbbbbb", 1),
    ];
    expect(reReviewRates(events, [0, 15_000]).delta.reviews).toBe(0);
    expect(reReviewRates(events, [15_000, 100_000]).delta.reviews).toBe(1);
  });

  it("reads each pull request on its own", () => {
    const events = [
      ...FIRST(1),
      review(20, 2, "started:bbbbbbbb"),
      review(30, 2, "posted:bbbbbbbb", 1),
    ];
    expect(reReviewRates(events, ALL).full.reviews).toBe(0);
  });

  it("has no rate for either kind with no review", () => {
    expect(reReviewRates([], ALL)).toEqual({
      delta: { reviews: 0, withFindings: 0, rate: null },
      full: { reviews: 0, withFindings: 0, rate: null },
    });
  });
});
