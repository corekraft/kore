import { describe, expect, it, vi } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import {
  mainMergeReReviews,
  reReviewStarts,
  type FlaggedReReview,
} from "./main-merge-re-reviews.js";

vi.mock("./github-waits.js", () => ({
  time: (event: LedgerEvent) => Date.parse(event.occurredAt),
}));
vi.mock("./scope.js", () => ({
  inWindow: (window: [number, number], at: number) =>
    at >= window[0] && at < window[1],
}));
vi.mock("./date-split.js", () => ({
  splitSpanAt: (span: [number, number], at: Date) => ({
    before: [span[0], at.getTime()],
    after: [at.getTime(), span[1]],
  }),
}));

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

const FIRST = (n: number) => [
  review(1, n, "started:aaaaaaaa"),
  review(10, n, "posted:aaaaaaaa", 1),
];

const flagged = (seconds: number, aloneMerge: boolean): FlaggedReReview => ({
  number: 1,
  earlier: "aaaaaaaa",
  head: "bbbbbbbb",
  at: seconds * 1000,
  aloneMerge,
});

describe("reReviewStarts finds each re-review by the earlier verdict it follows", () => {
  it("names a re-review by its earlier verdict head and its own head", () => {
    const starts = reReviewStarts(
      [...FIRST(1), review(20, 1, "started:bbbbbbbb")],
      ALL,
    );
    expect(starts).toEqual([
      { number: 1, earlier: "aaaaaaaa", head: "bbbbbbbb", at: 20_000 },
    ]);
  });

  it("does not count a first review, which follows no earlier verdict", () => {
    expect(reReviewStarts(FIRST(1), ALL)).toEqual([]);
  });

  it("names the latest earlier verdict when several came before the start", () => {
    const starts = reReviewStarts(
      [
        ...FIRST(1),
        review(15, 1, "posted:cccccccc", 0),
        review(20, 1, "started:bbbbbbbb"),
      ],
      ALL,
    );
    expect(starts[0]?.earlier).toBe("cccccccc");
  });

  it("does not name a verdict on the start's own head as the earlier one", () => {
    const starts = reReviewStarts(
      [
        ...FIRST(1),
        review(15, 1, "posted:bbbbbbbb", 0),
        review(20, 1, "started:bbbbbbbb"),
      ],
      ALL,
    );
    expect(starts[0]?.earlier).toBe("aaaaaaaa");
  });

  it("does not name a verdict that came after the start", () => {
    const starts = reReviewStarts(
      [
        ...FIRST(1),
        review(20, 1, "started:bbbbbbbb"),
        review(25, 1, "posted:cccccccc", 0),
      ],
      ALL,
    );
    expect(starts[0]?.earlier).toBe("aaaaaaaa");
  });

  it("counts only the starts inside the window", () => {
    const events = [...FIRST(1), review(20, 1, "started:bbbbbbbb")];
    expect(reReviewStarts(events, [0, 15_000])).toEqual([]);
    expect(reReviewStarts(events, [15_000, 100_000])).toHaveLength(1);
  });
});

describe("mainMergeReReviews counts the re-reviews that follow a merge of main alone", () => {
  const SPLIT = new Date(100_000);
  const WAITS = (span: [number, number]) => (span[0] === -Infinity ? 40 : 90);

  it("counts a re-review on the side it starts in, only when the check says it followed a merge of main alone", () => {
    const split = mainMergeReReviews(
      [flagged(20, true), flagged(30, false), flagged(200, false)],
      ALL,
      SPLIT,
      WAITS,
    );
    expect(split.before).toMatchObject({ reReviews: 2, afterMainMerge: 1 });
    expect(split.after).toMatchObject({ reReviews: 1, afterMainMerge: 0 });
  });

  it("states the split time as an ISO 8601 UTC time", () => {
    expect(mainMergeReReviews([], ALL, SPLIT, WAITS).at).toBe(
      SPLIT.toISOString(),
    );
  });

  it("reports the merge-stage wait of each side next to its count", () => {
    const split = mainMergeReReviews([], ALL, SPLIT, WAITS);
    expect(split.before.mergeStageWaitSeconds).toBe(40);
    expect(split.after.mergeStageWaitSeconds).toBe(90);
  });

  it("reads each side as zero when no re-review starts in it", () => {
    const split = mainMergeReReviews([], ALL, SPLIT, () => 0);
    expect(split.before).toEqual({
      reReviews: 0,
      afterMainMerge: 0,
      mergeStageWaitSeconds: 0,
    });
  });
});
