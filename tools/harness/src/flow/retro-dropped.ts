import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export function retroProposalsDropped(
  events: LedgerEvent[],
  window: Span,
): number {
  return events
    .filter((e) => e.kind === "retro.dropped" && inWindow(window, time(e)))
    .reduce((sum, e) => sum + (e.number ?? 0), 0);
}
