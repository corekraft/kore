import type { LedgerEvent } from "../ledger/index.js";
import { planWeightedTokens } from "./plan-tokens.js";
import type { ModelPrice, Rates } from "./writer-prices.js";
import type { PriceTable } from "./writer-dollars.js";
import { MAIN_SESSION_MODEL } from "./writer-usage.js";

const MILLION = 1_000_000;

function stepWeight(model: string, step: "low" | "high"): number | undefined {
  const counts = {
    model,
    lowInput: step === "low" ? MILLION : 0,
    lowCacheWrite5m: 0,
    lowCacheWrite1h: 0,
    lowCacheRead: 0,
    lowOutput: 0,
    highInput: step === "high" ? MILLION : 0,
    highCacheWrite5m: 0,
    highCacheWrite1h: 0,
    highCacheRead: 0,
    highOutput: 0,
  };
  const weighted = planWeightedTokens(counts);
  return weighted === undefined ? undefined : weighted / MILLION;
}

const ratesAt = (weight: number): Rates => ({
  inputPerMTok: weight * MILLION,
  cacheWrite5mPerMTok: weight * MILLION,
  cacheWrite1hPerMTok: weight * MILLION,
  cacheReadPerMTok: weight * MILLION,
  outputPerMTok: weight * MILLION,
});

export function planPricesOf(events: LedgerEvent[]): PriceTable {
  const models = new Set([MAIN_SESSION_MODEL]);
  for (const event of events) {
    if (event.kind === "token.split" && event.model !== undefined) {
      models.add(event.model);
    }
  }
  const table: Record<string, ModelPrice> = {};
  for (const model of models) {
    const low = stepWeight(model, "low");
    const high = stepWeight(model, "high");
    if (low !== undefined && high !== undefined) {
      table[model] = { ...ratesAt(low), overStep: ratesAt(high) };
    }
  }
  return table;
}
