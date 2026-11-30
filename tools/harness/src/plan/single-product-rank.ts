// The one ranked cross-domain product a capability serves, and that product's rank (#2613): the rule the pre-fill and the coverage check share. A capability that serves no ranked product, or several, has no single rank of its own.
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0190

import type { Capability } from "../kb/index.js";
import { productRank, type Rank, type Ranking } from "./ranking.js";

/** The one ranked product a capability serves and that product's rank, or undefined when it serves none or several. */
export function singleProductRank(
  capability: Pick<Capability, "products">,
  ranking: Ranking,
): { product: string; rank: Rank } | undefined {
  const ranked = capability.products.filter((name) =>
    ranking.products.has(name),
  );
  const [product] = ranked;
  if (ranked.length !== 1 || product === undefined) {
    return undefined;
  }
  const rank = productRank(ranking, product);
  return rank === undefined ? undefined : { product, rank };
}
