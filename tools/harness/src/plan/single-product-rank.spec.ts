// The one ranked product a capability serves (#2613): a capability serving exactly one ranked product gets that product's rank; one serving none or several has no single rank and inherits per product. productRank is mocked and stubbed per test, so this spec tests only the rule (ADR 0098).
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import { beforeEach, describe, expect, it, vi } from "vitest";
import { singleProductRank } from "./single-product-rank.js";
import { productRank, type Rank, type Ranking } from "./ranking.js";

vi.mock("./ranking.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./ranking.js")>()),
  productRank: vi.fn(),
}));

const URGENT_13: Rank = { value: 13, timeCriticality: "urgent" };
const NORMAL_2: Rank = { value: 2, timeCriticality: "normal" };

const RANKING: Ranking = {
  products: new Map([
    ["ship-an-app", URGENT_13],
    ["suborg-sandbox", NORMAL_2],
  ]),
  capabilities: new Map(),
};

beforeEach(() => {
  // Each test's ranking answers for its own products, as the real lookup would.
  vi.mocked(productRank).mockImplementation((ranking, product) =>
    ranking.products.get(product),
  );
});

describe("singleProductRank: the one ranked product a capability serves", () => {
  it("returns that product and its rank when the capability serves exactly one ranked product", () => {
    expect(
      singleProductRank({ products: ["suborgs", "ship-an-app"] }, RANKING),
    ).toEqual({ product: "ship-an-app", rank: URGENT_13 });
    expect(productRank).toHaveBeenCalledWith(RANKING, "ship-an-app");
  });

  it("returns nothing when the capability serves several ranked products, so it inherits per product", () => {
    expect(
      singleProductRank(
        { products: ["ship-an-app", "suborg-sandbox"] },
        RANKING,
      ),
    ).toBeUndefined();
  });

  it("returns nothing when the capability serves no ranked product", () => {
    expect(
      singleProductRank({ products: ["suborgs"] }, RANKING),
    ).toBeUndefined();
  });
});
