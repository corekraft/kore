import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { agentRowsIn } from "./cost-waiting-agents.js";
import { ceilingSharesIn } from "./cost-waiting-ceiling-shares.js";
import { ideasWithWritingIn } from "./cost-waiting-ideas-writing.js";
import { mergedChangesIn } from "./cost-waiting-merged.js";
import type { CostWaiting, CostWaitingOptions } from "./cost-waiting-types.js";

export type * from "./cost-waiting-types.js";

export function costWaitingIn(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingOptions,
): CostWaiting {
  const mergedChanges = mergedChangesIn(events, window, options);
  return {
    agents: agentRowsIn(events, window, options),
    ...ideasWithWritingIn(events, window, options),
    mergedChanges,
    ceilingShares: ceilingSharesIn(
      events,
      window,
      options,
      mergedChanges.changes,
    ),
  };
}
