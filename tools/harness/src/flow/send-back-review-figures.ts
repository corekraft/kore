import type { LedgerEvent } from "../ledger/index.js";
import { reviewRoundsIn, type ReviewRounds } from "./review-rounds.js";
import {
  reviewRoundsSplitIn,
  type ReviewRoundsSplit,
} from "./review-rounds-split.js";
import type { Span } from "./scope.js";
import { sendBackTiersIn, type SendBackTiers } from "./send-back-tiers.js";
import {
  sendBackTiersSplitIn,
  type SendBackTiersSplit,
} from "./send-back-tiers-split.js";
import { MODEL_PRICES } from "./writer-prices.js";

export interface SendBackAndReviewFigures
  extends SendBackTiersSplit, ReviewRoundsSplit {
  sendBackTiers: SendBackTiers;
  reviewRounds: ReviewRounds;
}

export function sendBackAndReviewFiguresIn(
  events: LedgerEvent[],
  window: Span,
  splitAt: Date | undefined,
  minCategorised: number,
): SendBackAndReviewFigures {
  const tiers = Object.keys(MODEL_PRICES);
  return {
    sendBackTiers: sendBackTiersIn(events, window, tiers, minCategorised),
    ...sendBackTiersSplitIn(events, window, splitAt, minCategorised),
    reviewRounds: reviewRoundsIn(events, window, tiers),
    ...reviewRoundsSplitIn(events, window, splitAt),
  };
}
