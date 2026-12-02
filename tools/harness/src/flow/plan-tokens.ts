import type { SplitOrigin } from "../ledger/index.js";
import { MODEL_PRICES, PRICE_BASELINE, type Rates } from "./writer-prices.js";

export type PlanTokenCounts = Pick<
  SplitOrigin,
  | "model"
  | "lowInput"
  | "lowCacheWrite5m"
  | "lowCacheWrite1h"
  | "lowCacheRead"
  | "lowOutput"
  | "highInput"
  | "highCacheWrite5m"
  | "highCacheWrite1h"
  | "highCacheRead"
  | "highOutput"
>;

function stepWeight(model: string, step: "low" | "high"): number | undefined {
  const price = Object.hasOwn(MODEL_PRICES, model)
    ? MODEL_PRICES[model]
    : undefined;
  const base = MODEL_PRICES[PRICE_BASELINE];
  if (price === undefined || base === undefined) {
    return undefined;
  }
  const rates: Rates =
    step === "high" && price.overStep !== undefined ? price.overStep : price;
  return rates.inputPerMTok / base.inputPerMTok;
}

export function planWeightedTokens(
  counts: PlanTokenCounts,
): number | undefined {
  const lowWeight = stepWeight(counts.model, "low");
  const highWeight = stepWeight(counts.model, "high");
  if (lowWeight === undefined || highWeight === undefined) {
    return undefined;
  }
  const low =
    counts.lowInput +
    counts.lowCacheWrite5m +
    counts.lowCacheWrite1h +
    counts.lowCacheRead +
    counts.lowOutput;
  const high =
    counts.highInput +
    counts.highCacheWrite5m +
    counts.highCacheWrite1h +
    counts.highCacheRead +
    counts.highOutput;
  return low * lowWeight + high * highWeight;
}
