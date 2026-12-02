import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { planPricesOf } from "./plan-prices.js";
import { orchestrateDollarsIn } from "./writer-orchestrate.js";

export interface AssumedPart {
  sessions: number;
  plan: number;
  unweighted: string[];
}

export function assumedPartIn(
  events: LedgerEvent[],
  span: Span,
): AssumedPart | undefined {
  const read = orchestrateDollarsIn(events, span, planPricesOf(events));
  if (read.assumedTokens === 0) {
    return undefined;
  }
  return {
    sessions: read.assumedSessions,
    plan: read.assumed,
    unweighted: read.unpriced,
  };
}
