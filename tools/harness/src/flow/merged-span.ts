import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const DAY_MS = 86_400_000;

export const DEFAULT_MERGED_TRAILING_DAYS = 7;

export function trailingBefore(
  window: Span,
  trailingDays: number,
  asOf: Date,
): Span {
  const end = Number.isFinite(window[0]) ? window[0] : asOf.getTime();
  return [end - trailingDays * DAY_MS, end];
}

export function mergedIn(events: LedgerEvent[], span: Span): number {
  return events.filter((e) => e.kind === "pr.merged" && inWindow(span, time(e)))
    .length;
}
