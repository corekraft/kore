import { describe, expect, it } from "vitest";
import { nameBottleneck } from "./bottleneck.js";
import type { Stage } from "./stage-of.js";
import { Tally } from "./tally.js";

function tallyOf(...waiting: [Stage, number][]): Tally {
  const tally = new Tally();
  for (const [stage, ms] of waiting) {
    tally.addMs(stage, "waitingMs", ms);
  }
  return tally;
}

describe("nameBottleneck names the stage with the most waiting time", () => {
  it("names the stage and its share of all waiting", () => {
    expect(
      nameBottleneck(tallyOf(["write", 1000], ["review", 3000]), 3, 3),
    ).toEqual({
      bottleneck: { stage: "review", waitingSeconds: 3, share: 0.75 },
      bottleneckNote: null,
    });
  });

  it("names the earlier stage on an exact tie", () => {
    expect(
      nameBottleneck(tallyOf(["write", 2000], ["review", 2000]), 3, 3)
        .bottleneck?.stage,
    ).toBe("write");
  });

  it("names none, and says why, with too few completed ideas", () => {
    expect(nameBottleneck(tallyOf(["write", 1000]), 1, 3)).toEqual({
      bottleneck: null,
      bottleneckNote:
        "Not enough data: 1 of 3 completed ideas needed to name a bottleneck.",
    });
  });

  it("names none when no waiting time was recorded", () => {
    expect(nameBottleneck(tallyOf(), 3, 3)).toEqual({
      bottleneck: null,
      bottleneckNote: "No waiting time recorded, so there is no bottleneck.",
    });
  });
});
