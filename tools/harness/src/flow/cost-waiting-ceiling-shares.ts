import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { maxOf } from "./fold.js";
import { time } from "./github-waits.js";
import { agentSharesIn } from "./cost-waiting-shares-agents.js";
import { ideaSharesIn } from "./cost-waiting-shares-ideas.js";
import { mergedSharesIn } from "./cost-waiting-shares-merged.js";
import { RATE_DAYS, type CeilingShares } from "./cost-waiting-shares-types.js";
import type {
  CostWaitingOptions,
  MergedChangeFigure,
} from "./cost-waiting-types.js";

const DAY_MS = 86_400_000;

function trailingWeek(
  events: LedgerEvent[],
  window: Span,
  asOf: Date | undefined,
): Span {
  const end = Number.isFinite(window[1])
    ? window[1]
    : (asOf?.getTime() ?? maxOf(events.map(time)));
  return [end - RATE_DAYS * DAY_MS, end];
}

export function ceilingSharesIn(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingOptions,
  changes: MergedChangeFigure[],
): CeilingShares {
  return {
    ceiling: options.weeklyTokenCeiling ?? "not set",
    agents: agentSharesIn(
      events,
      trailingWeek(events, window, options.asOf),
      options,
    ),
    mergedChanges: mergedSharesIn(events, window, options, changes),
    ideas: ideaSharesIn(events, window, options),
  };
}
