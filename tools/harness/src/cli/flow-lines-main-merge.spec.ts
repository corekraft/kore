import { describe, expect, it } from "vitest";
import { mainMergeLines } from "./flow-lines-main-merge.js";

describe("mainMergeLines prints the re-reviews after a merge of main alone, with the merge-stage wait beside them", () => {
  it("gives the count and the merge-stage wait of each side, split at the time given", () => {
    expect(
      mainMergeLines({
        at: "2026-01-01T00:00:00.000Z",
        before: { reReviews: 3, afterMainMerge: 1, mergeStageWaitSeconds: 120 },
        after: { reReviews: 2, afterMainMerge: 0, mergeStageWaitSeconds: 60 },
      }),
    ).toEqual([
      "Re-reviews that follow a merge of main alone, split at 2026-01-01T00:00:00.000Z: before 1 of 3 re-reviews, merge-stage wait 120s; after 0 of 2 re-reviews, merge-stage wait 60s",
    ]);
  });
});
