import type { LedgerEvent } from "../ledger/index.js";
import type { Span } from "./scope.js";
import { eventsByIdea } from "./cost-waiting-ideas.js";
import { ideasWithWritingIn } from "./cost-waiting-ideas-writing.js";
import { levelOf, readingOf, type ShareUnit } from "./cost-waiting-shares.js";
import { ideaSpanSeconds } from "./cost-waiting-shares-span.js";
import { SIZE_LABEL, type IdeaShares } from "./cost-waiting-shares-types.js";
import type { CostWaitingOptions } from "./cost-waiting-types.js";
import { planPricesOf } from "./plan-prices.js";

export function ideaSharesIn(
  events: LedgerEvent[],
  window: Span,
  options: CostWaitingOptions,
): IdeaShares {
  const planned = { ...options, prices: planPricesOf(events) };
  const ceiling = options.weeklyTokenCeiling;
  const byIdea = eventsByIdea(events);
  const units = ideasWithWritingIn(events, window, planned).ideas.map(
    (row) => ({
      idea: row.idea,
      unit: {
        plan: row.dollars ?? 0,
        unweighted: row.unpricedModels ?? [],
        spanSeconds: ideaSpanSeconds(byIdea.get(row.idea) ?? []),
      } satisfies ShareUnit,
    }),
  );
  return {
    ...levelOf(
      SIZE_LABEL,
      units.map(({ unit }) => unit),
      { ceiling, minimum: options.minimum },
    ),
    rows: units.map(({ idea, unit }) => ({
      idea,
      share: readingOf(SIZE_LABEL, unit, { ceiling }),
    })),
  };
}
