import { describe, expect, it, vi } from "vitest";
import { criticalFirst } from "./queue-factory-apply.js";

vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("../queue/index.js", () => ({
  isFactory: (labels: readonly string[]) => labels.includes("product-factory"),
  isBudgeted: (labels: readonly string[]) =>
    labels.includes("product-factory") &&
    !(labels.includes("bug") && labels.includes("tier:0")),
}));

const FACTORY = "product-factory";

const labels = new Map([
  [1, [FACTORY]],
  [2, ["product-ship-an-app"]],
]);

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
