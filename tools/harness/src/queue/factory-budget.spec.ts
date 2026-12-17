import { describe, expect, it } from "vitest";
import { applyFactoryBudget, isBudgeted, isFactory } from "./factory-budget.js";

const FACTORY = "product-factory";

const share = (factory: number, inFlight: number) => ({
  share: inFlight === 0 ? null : factory / inFlight,
  limit: 0.3,
});

const ready = [{ number: 1 }, { number: 2 }];
const labels = new Map([
  [1, [FACTORY]],
  [2, ["product-ship-an-app"]],
]);

describe("applyFactoryBudget refuses a factory ticket at or over the limit", () => {
  it.each([
    ["at", share(3, 10)],
    ["over", share(1, 2)],
  ])("refuses a factory ticket %s the limit", (_, at) => {
    expect(applyFactoryBudget(ready, labels, at)).toEqual({
      kept: [{ number: 2 }],
      refused: [1],
    });
  });

  it.each([
    ["under the limit", share(2, 10)],
    ["with nothing in flight", share(0, 0)],
  ])("keeps a factory ticket %s", (_, under) => {
    expect(applyFactoryBudget(ready, labels, under)).toEqual({
      kept: ready,
      refused: [],
    });
  });

  it("passes a bug with tier:now-1 at the limit", () => {
    const urgent = new Map([[1, [FACTORY, "bug", "tier:now-1"]]]);

    expect(applyFactoryBudget(ready, urgent, share(1, 1)).refused).toEqual([]);
  });

  it("passes a bug with any tier:now- label at the limit", () => {
    const urgent = new Map([[1, [FACTORY, "bug", "tier:now-3"]]]);

    expect(applyFactoryBudget(ready, urgent, share(1, 1)).refused).toEqual([]);
  });

  it.each([["bug"], ["tier:now-1"], ["tier:next-1"], ["tier:factory-3"]])(
    "refuses a factory ticket labelled only %s",
    (label) => {
      const partial = new Map([[1, [FACTORY, label]]]);

      expect(applyFactoryBudget(ready, partial, share(1, 1)).refused).toEqual([
        1,
      ]);
    },
  );

  it("never refuses while the share is unknown, with no ticket in flight", () => {
    expect(applyFactoryBudget(ready, labels, share(0, 0)).refused).toEqual([]);
  });
});

describe("isFactory and isBudgeted read the product-factory label alone", () => {
  it("names a factory ticket by its label, and a budgeted one unless it is an urgent bug", () => {
    expect(isFactory([FACTORY])).toBe(true);
    expect(isFactory(["product-ship-an-app"])).toBe(false);
    expect(isBudgeted([FACTORY, "bug", "tier:now-1"])).toBe(false);
    expect(isBudgeted([FACTORY])).toBe(true);
  });
});
