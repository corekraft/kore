import { describe, expect, it } from "vitest";
import { mergeStageLines } from "./flow-lines-merge-stage.js";

const none = { count: 0, p50Seconds: null, p60Seconds: null };

describe("the merge stage lines of the human flow report", () => {
  it("print each part with its count, p50 and p60, in queue wait, review start, review time order", () => {
    expect(
      mergeStageLines({
        mergeStageSplit: {
          queueWait: { count: 4, p50Seconds: 120, p60Seconds: 150 },
          timeToReviewStart: { count: 3, p50Seconds: 30, p60Seconds: 45 },
          reviewTime: { count: 3, p50Seconds: 60, p60Seconds: 75 },
        },
      }),
    ).toEqual([
      "Merge stage, queue wait: 4 merged changes, p50 120s, p60 150s",
      "Merge stage, time to review start: 3 merged changes, p50 30s, p60 45s",
      "Merge stage, review time: 3 merged changes, p50 60s, p60 75s",
    ]);
  });

  it("say no merged change has the part recorded, never a zero, when a part has none", () => {
    expect(
      mergeStageLines({
        mergeStageSplit: {
          queueWait: none,
          timeToReviewStart: none,
          reviewTime: none,
        },
      }),
    ).toEqual([
      "Merge stage, queue wait: no merged change with this part recorded in this range",
      "Merge stage, time to review start: no merged change with this part recorded in this range",
      "Merge stage, review time: no merged change with this part recorded in this range",
    ]);
  });

  it("print nothing when the report carries no split, which is the flag-off report", () => {
    expect(mergeStageLines({})).toEqual([]);
  });
});
