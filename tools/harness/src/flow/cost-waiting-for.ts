import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { costWaitingIn, type CostWaiting } from "./cost-waiting.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import { MODEL_PRICES } from "./writer-prices.js";

export type { CostWaiting };

export interface CostWaitingFor {
  cost?: Partial<CostOptions>;
  weeklyTokenCeiling?: number | undefined;
  asOf?: Date | undefined;
}

export function costWaitingFor(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingFor,
): CostWaiting {
  return costWaitingIn(events, window, {
    prices: MODEL_PRICES,
    minimum: options.cost?.minMergedChanges ?? DEFAULT_COST.minMergedChanges,
    weeklyTokenCeiling: options.weeklyTokenCeiling,
    asOf: options.asOf,
  });
}
