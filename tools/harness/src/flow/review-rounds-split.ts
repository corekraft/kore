import type { LedgerEvent } from "../ledger/index.js";
import { splitFiguresAt, type SplitFigures } from "./date-split.js";
import { reviewRoundsIn, type ReviewRounds } from "./review-rounds.js";
import type { Span } from "./scope.js";
import { MODEL_PRICES } from "./writer-prices.js";

export interface ReviewRoundsSplit {
  reviewRoundsSplit?: SplitFigures<ReviewRounds>;
}

export function reviewRoundsSplitIn(
  events: LedgerEvent[],
  span: Span,
  splitAt: Date | undefined,
): ReviewRoundsSplit {
  if (splitAt === undefined) {
    return {};
  }
  return {
    reviewRoundsSplit: splitFiguresAt(span, splitAt, (side) =>
      reviewRoundsIn(events, side, Object.keys(MODEL_PRICES)),
    ),
  };
}
