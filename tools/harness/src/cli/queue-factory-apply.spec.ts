import { beforeEach, describe, expect, it, vi } from "vitest";
import { factoryShare, type FactoryShare } from "../goal/index.js";
import { applyFactoryBudget } from "./queue-factory-apply.js";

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
