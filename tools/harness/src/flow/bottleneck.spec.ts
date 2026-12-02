import { describe, expect, it } from "vitest";
import { nameBottleneck } from "./bottleneck.js";
import type { Tally } from "./tally.js";

function tallyOf(waitingMs: Record<string, number>): Tally {
  return {
    totals: new Map(
      Object.entries(waitingMs).map(([stage, ms]) => [
        stage,
        { waitingMs: ms },
      ]),
    ),
  } as unknown as Tally;
}

describe("nameBottleneck names the stage with the most waiting time", () => {
  it("names the stage and its share of all waiting", () => {
    expect(nameBottleneck(tallyOf({ plan: 1000, review: 3000 }), 3, 3)).toEqual(
      {
        bottleneck: { stage: "review", waitingSeconds: 3, share: 0.75 },
        bottleneckNote: null,
      },
    );
  });

  it("names the earlier stage on an exact tie", () => {
    expect(
      nameBottleneck(tallyOf({ plan: 2000, review: 2000 }), 3, 3).bottleneck
        ?.stage,
    ).toBe("plan");
  });

  it("names none, and says why, with too few completed ideas", () => {
    expect(nameBottleneck(tallyOf({ plan: 1000 }), 1, 3)).toEqual({
      bottleneck: null,
      bottleneckNote:
        "Not enough data: 1 of 3 completed ideas needed to name a bottleneck.",
    });
  });

  it("names none when no waiting time was recorded", () => {
    expect(nameBottleneck(tallyOf({ plan: 0 }), 3, 3)).toEqual({
      bottleneck: null,
      bottleneckNote: "No waiting time recorded, so there is no bottleneck.",
    });
  });
});
