import type { LedgerEvent } from "../ledger/index.js";
import { maxOf, minOf } from "./fold.js";
import { firstTime, time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";
import { median } from "./wip.js";

/** Seconds from each completed idea's first event to its outcome event. */
export interface LeadTime {
  ideas: { idea: string; seconds: number }[];
  /** Null when no idea has an outcome. */
  medianSeconds: number | null;
  maxSeconds: number | null;
}

export const firstClosed = (own: LedgerEvent[]) =>
  firstTime(own, (e) => e.kind === "issue.closed");

/** Each idea completed in the range, from its first event to its first issue.closed, with median and maximum. */
export function leadTime(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
): LeadTime {
  const ideas: LeadTime["ideas"] = [];
  for (const [idea, own] of byIdea) {
    const outcome = firstClosed(own);
    if (outcome !== undefined && inWindow(window, outcome)) {
      const first = minOf(own.map(time));
      ideas.push({ idea, seconds: (outcome - first) / 1000 });
    }
  }
  ideas.sort((a, b) =>
    a.idea.localeCompare(b.idea, undefined, { numeric: true }),
  );
  const seconds = ideas.map((i) => i.seconds);
  return {
    ideas,
    medianSeconds: median(seconds),
    maxSeconds: seconds.length === 0 ? null : maxOf(seconds),
  };
}
