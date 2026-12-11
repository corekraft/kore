import type { LedgerEvent } from "../ledger/index.js";
import { mergedSessions, type MergedSessions } from "./merged-sessions.js";
import type { ReportOptions } from "./report.js";
import type { Tally } from "./tally.js";

export function mergedSessionsSplitIn(
  events: LedgerEvent[],
  options: ReportOptions,
  tally: Tally,
): { mergedSessionsSplit?: MergedSessions } {
  const { splitAt } = options;
  if (options.sessionsPerMerged !== true || splitAt === undefined) {
    return {};
  }
  return {
    mergedSessionsSplit: mergedSessions(
      events,
      { ...options, splitAt },
      (span) => tally.activeSecondsIn(span),
    ),
  };
}
