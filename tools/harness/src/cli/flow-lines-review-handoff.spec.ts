import { describe, expect, it } from "vitest";
import { reviewHandoffLines } from "./flow-lines-review-handoff.js";

const none = { count: 0, p50Seconds: null, p60Seconds: null };

describe("the review hand-off lines of the human flow report (#2993)", () => {
  it("print each interval with its count, p50 and p60", () => {
    expect(
      reviewHandoffLines({
        openToStart: { count: 4, p50Seconds: 30, p60Seconds: 45 },
        startToVerdict: { count: 3, p50Seconds: 60, p60Seconds: 75 },
      }),
    ).toEqual([
      "Review hand-off, open to review start: 4 pull requests, p50 30s, p60 45s",
      "Review hand-off, review start to verdict: 3 pull requests, p50 60s, p60 75s",
    ]);
  });

  it("say no review was recorded, never a zero, when an interval has none", () => {
    expect(
      reviewHandoffLines({ openToStart: none, startToVerdict: none }),
    ).toEqual([
      "Review hand-off, open to review start: no recorded review starts in this range",
      "Review hand-off, review start to verdict: no recorded review starts in this range",
    ]);
  });
});
