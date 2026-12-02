import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import type { Span } from "./scope.js";
import { writerArmsIn, type WriterArms } from "./writer-arms.js";
import { mergedChangeWriterCost, type WriterCost } from "./writer-cost.js";
import { MODEL_PRICES } from "./writer-prices.js";
import {
  reviewViolationFiguresIn,
  type ReviewViolationFigures,
} from "./review-violation-figures.js";
import {
  sendBackAndReviewFiguresIn,
  type SendBackAndReviewFigures,
} from "./send-back-review-figures.js";

export interface WriterFigures
  extends SendBackAndReviewFigures, ReviewViolationFigures {
  writerCost: WriterCost;
  writerArms: WriterArms;
}

export function writerFiguresIn(
  events: LedgerEvent[],
  window: Span,
  options: {
    asOf: Date;
    cost?: Partial<CostOptions>;
    windowEffort?: string;
    splitAt?: Date;
  },
): WriterFigures {
  const { minCategorisedSendBacks, minMergedChanges } = {
    ...DEFAULT_COST,
    ...options.cost,
  };
  return {
    writerCost: mergedChangeWriterCost(events, window, options),
    writerArms: writerArmsIn(events, window, MODEL_PRICES, {
      minMergedChanges,
      ...(options.windowEffort === undefined
        ? {}
        : { windowEffort: options.windowEffort }),
    }),
    ...sendBackAndReviewFiguresIn(
      events,
      window,
      options.splitAt,
      minCategorisedSendBacks,
    ),
    ...reviewViolationFiguresIn(
      events,
      window,
      options.splitAt,
      minMergedChanges,
    ),
  };
}
