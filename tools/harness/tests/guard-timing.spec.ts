import { describe, expect, it } from "vitest";
import { timeInTurns } from "../integration/guard-timing-support.js";

const readingsFor = (...lists: number[][]) => {
  const fns = lists.map((): (() => void) => () => {});
  const queues = new Map(fns.map((fn, i) => [fn, [...(lists[i] ?? [])]]));
  const measure = (fn: () => void): number => {
    const next = queues.get(fn)?.shift();
    if (next === undefined) {
      throw new Error("the scripted readings ran out for this call");
    }
    return next;
  };
  return { fns, measure };
};

describe("timeInTurns", () => {
  it("judges each call by its fastest round, not its middle one", () => {
    const { fns, measure } = readingsFor(
      [5, 1, 9, 3, 7, 2, 8, 6, 4],
      [12, 10, 14, 11, 13, 16, 15, 18, 17],
    );
    expect(timeInTurns(fns, measure)).toEqual([
      { minimum: 1, median: 5 },
      { minimum: 10, median: 14 },
    ]);
  });

  it("times each call once per round, in turn, so the calls share the load", () => {
    const order: string[] = [];
    const bare = () => {};
    const guard = () => {};
    timeInTurns(
      [bare, guard],
      (fn) => {
        order.push(fn === bare ? "bare" : "guard");
        return 1;
      },
      3,
    );
    expect(order).toEqual(["bare", "guard", "bare", "guard", "bare", "guard"]);
  });

  it("runs nine rounds of each call unless told otherwise", () => {
    const { fns, measure } = readingsFor([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const [timing] = timeInTurns(fns, measure);
    expect(timing).toEqual({ minimum: 1, median: 5 });
  });
});
