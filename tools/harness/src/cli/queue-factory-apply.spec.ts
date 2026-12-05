import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryShare, type FactoryShare } from "../goal/index.js";
import { applyFactoryBudget, criticalFirst } from "./queue-factory-apply.js";

vi.mock("../goal/index.js", () => ({ factoryShare: vi.fn() }));

const FACTORY = "product-factory";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(factoryShare).mockImplementation(([issue]) => ({
    inFlight: 1,
    factory: issue?.labels.includes(FACTORY) ? 1 : 0,
    share: null,
    limit: 0.3,
  }));
});

const share = (factory: number, inFlight: number): FactoryShare => ({
  inFlight,
  factory,
  share: inFlight === 0 ? null : factory / inFlight,
  limit: 0.3,
});

const ready = [{ number: 1 }, { number: 2 }];
const labels = new Map([
  [1, [FACTORY]],
  [2, ["product-ship-an-app"]],
]);

describe("applyFactoryBudget", () => {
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

  it("passes a bug with tier:0 at the limit", () => {
    const urgent = new Map([[1, [FACTORY, "bug", "tier:0"]]]);

    expect(applyFactoryBudget(ready, urgent, share(1, 1)).refused).toEqual([]);
  });

  it.each([["bug"], ["tier:0"]])(
    "refuses a factory ticket labelled only %s",
    (label) => {
      const partial = new Map([[1, [FACTORY, label]]]);

      expect(applyFactoryBudget(ready, partial, share(1, 1)).refused).toEqual([
        1,
      ]);
    },
  );
});

describe("criticalFirst", () => {
  const PRODUCT = "product-ship-an-app";
  const BUG_TIER0 = [FACTORY, "bug", "tier:0"];

  it("lists a critical-path product ticket ahead of a factory ticket listed before it", () => {
    const kinds = new Map([
      [1, [FACTORY]],
      [2, [PRODUCT]],
    ]);
    const order = [{ number: 1 }, { number: 2 }];

    expect(
      criticalFirst(order, kinds, new Set([2])).map((i) => i.number),
    ).toEqual([2, 1]);
  });

  it("keeps a bug with tier:0 ahead of the critical-path product ticket", () => {
    const kinds = new Map([
      [1, BUG_TIER0],
      [2, [PRODUCT]],
    ]);
    const order = [{ number: 1 }, { number: 2 }];

    expect(criticalFirst(order, kinds, new Set([2]))).toEqual(order);
  });

  it("leaves the order alone when no critical-path product ticket is ready", () => {
    const order = [{ number: 1 }, { number: 2 }];

    expect(criticalFirst(order, labels, new Set([3]))).toEqual(order);
  });

  it("never promotes a critical-path ticket that is itself a factory ticket", () => {
    const order = [{ number: 1 }, { number: 2 }];
    const factoryOnPath = new Map([
      [1, [FACTORY]],
      [2, [PRODUCT]],
    ]);

    expect(criticalFirst(order, factoryOnPath, new Set([1]))).toEqual(order);
  });

  it("moves each factory ticket listed before the critical one behind it, keeping the rest in order", () => {
    const order = [{ number: 1 }, { number: 4 }, { number: 2 }, { number: 3 }];
    const kinds = new Map([
      [1, [FACTORY]],
      [2, [PRODUCT]],
      [3, [FACTORY]],
      [4, ["product-other"]],
    ]);

    expect(
      criticalFirst(order, kinds, new Set([2])).map((i) => i.number),
    ).toEqual([4, 2, 1, 3]);
  });

  it("keeps a bug with tier:0 in place when the factory tickets before the critical one move", () => {
    const kinds = new Map([
      [1, [FACTORY]],
      [2, BUG_TIER0],
      [3, [PRODUCT]],
    ]);
    const order = [{ number: 1 }, { number: 2 }, { number: 3 }];

    expect(
      criticalFirst(order, kinds, new Set([3])).map((i) => i.number),
    ).toEqual([2, 3, 1]);
  });
});
