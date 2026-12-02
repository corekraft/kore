import {
  HANDOVER_REASONS,
  type HandoverReason,
  type LedgerEvent,
} from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import { time } from "./github-waits.js";
import { mergedIn } from "./merged-span.js";
import { inWindow, type Span } from "./scope.js";

export type HandoverCount =
  | { status: "insufficient"; reason: string }
  | {
      status: "ok";
      handovers: number;
      merged: number;
      byReason: Record<HandoverReason, number>;
    };

const NO_SOURCE = "no handover reason recorded in the window";

export function handoverCount(
  events: LedgerEvent[],
  window: Span,
  cost: Partial<CostOptions> = {},
): HandoverCount {
  const reasons = events.flatMap((event) =>
    event.kind === "session.send" &&
    event.handover !== undefined &&
    event.senderRole === undefined &&
    inWindow(window, time(event))
      ? [event.handover]
      : [],
  );
  if (reasons.length === 0) {
    return { status: "insufficient", reason: NO_SOURCE };
  }
  const merged = mergedIn(events, window);
  const needed = { ...DEFAULT_COST, ...cost }.minMergedChanges;
  if (merged < needed) {
    return {
      status: "insufficient",
      reason: `${merged} of ${needed} merged changes needed`,
    };
  }
  const byReason = Object.fromEntries(
    HANDOVER_REASONS.map((reason) => [reason, 0]),
  ) as Record<HandoverReason, number>;
  for (const reason of reasons) {
    byReason[reason] += 1;
  }
  return { status: "ok", handovers: reasons.length, merged, byReason };
}
