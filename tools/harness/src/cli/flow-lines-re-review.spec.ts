import { describe, expect, it } from "vitest";
import { reReviewLines } from "./flow-lines-re-review.js";

describe("the re-review lines of the human flow report (#3018)", () => {
  it("print the finding rate of delta and full re-reviews with their counts, so the two read apart", () => {
    expect(
      reReviewLines({
        delta: { reviews: 4, withFindings: 1, rate: 0.25 },
        full: { reviews: 5, withFindings: 2, rate: 0.4 },
      }),
    ).toEqual([
      "Re-review finding rate, delta reviews: 1 of 4 re-reviews found violations, 25%",
      "Re-review finding rate, full reviews: 2 of 5 re-reviews found violations, 40%",
    ]);
  });

  it("say no re-review was recorded, never a zero rate, when a kind has none", () => {
    const none = { reviews: 0, withFindings: 0, rate: null };
    expect(reReviewLines({ delta: none, full: none })).toEqual([
      "Re-review finding rate, delta reviews: no re-review with a verdict in this range",
      "Re-review finding rate, full reviews: no re-review with a verdict in this range",
    ]);
  });
});
