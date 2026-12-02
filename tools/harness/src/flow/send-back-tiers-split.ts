import type { LedgerEvent } from "../ledger/index.js";
import { splitFiguresAt, type SplitFigures } from "./date-split.js";
import { sendBackTiersIn, type SendBackTiers } from "./send-back-tiers.js";
import type { Span } from "./scope.js";
import { MODEL_PRICES } from "./writer-prices.js";

export interface SendBackTiersSplit {
  sendBackTiersSplit?: SplitFigures<SendBackTiers>;
}

export function sendBackTiersSplitIn(
  events: LedgerEvent[],
  span: Span,
  splitAt: Date | undefined,
  minCategorised: number,
): SendBackTiersSplit {
  if (splitAt === undefined) {
    return {};
  }
  return {
    sendBackTiersSplit: splitFiguresAt(span, splitAt, (side) =>
      sendBackTiersIn(events, side, Object.keys(MODEL_PRICES), minCategorised),
    ),
  };
}
