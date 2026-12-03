import type { Capability } from "../kb/index.js";
import { productRank, type Rank, type Ranking } from "./ranking.js";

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
