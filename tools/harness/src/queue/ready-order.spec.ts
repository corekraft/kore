import { describe, expect, it } from "vitest";
import { readyOrder, type ReadyItem } from "./lanes-ready.js";

const item = (number: number, extra: Partial<ReadyItem> = {}): ReadyItem => ({
  number,
  priority: 2,
  unblocks: 0,
  class: "standard",
  score: 0,
  ...extra,
});

describe("readyOrder: the order a lane's ready items and the lanes' heads sort by", () => {
  it("sorts by bd priority first when no ranking exists, ignoring class and score", () => {
    const compare = readyOrder(false);
    const urgent = item(1, { priority: 0, class: "standard", score: 0 });
    const expedite = item(2, { priority: 2, class: "expedite", score: 13 });
    expect([expedite, urgent].sort(compare).map((i) => i.number)).toEqual([
      1, 2,
    ]);
  });

  it("sorts expedite before standard, then by score, once a ranking exists", () => {
    const compare = readyOrder(true);
    const standard = item(1, { priority: 0, class: "standard", score: 99 });
    const lowScore = item(2, { priority: 2, class: "expedite", score: 1 });
    const highScore = item(3, { priority: 2, class: "expedite", score: 8 });
    expect(
      [standard, lowScore, highScore].sort(compare).map((i) => i.number),
    ).toEqual([3, 2, 1]);
  });
});
