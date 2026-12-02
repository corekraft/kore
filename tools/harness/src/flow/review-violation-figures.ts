import type { LedgerEvent } from "../ledger/index.js";
import { breakEvenIn, type BreakEven } from "./break-even.js";
import { splitFiguresAt, type SplitFigures } from "./date-split.js";
import type { Span } from "./scope.js";
import {
  violationsByRuleIn,
  type ViolationsByRule,
} from "./violation-rules.js";
import { MODEL_PRICES } from "./writer-prices.js";

export interface ReviewViolationFigures {
  violationsByRule: ViolationsByRule;
  violationsByRuleSplit?: SplitFigures<ViolationsByRule>;
  breakEven: BreakEven;
  breakEvenSplit?: SplitFigures<BreakEven>;
}

export function reviewViolationFiguresIn(
  events: LedgerEvent[],
  window: Span,
  splitAt: Date | undefined,
  minMergedChanges: number,
): ReviewViolationFigures {
  const tiers = Object.keys(MODEL_PRICES);
  const violations = (span: Span) => violationsByRuleIn(events, span, tiers);
  const rework = (span: Span) => breakEvenIn(events, span, minMergedChanges);
  return {
    violationsByRule: violations(window),
    ...(splitAt === undefined
      ? {}
      : { violationsByRuleSplit: splitFiguresAt(window, splitAt, violations) }),
    breakEven: rework(window),
    ...(splitAt === undefined
      ? {}
      : { breakEvenSplit: splitFiguresAt(window, splitAt, rework) }),
  };
}
