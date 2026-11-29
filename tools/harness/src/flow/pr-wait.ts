// The PR wait (plan 18, step 1; #2321): the hours from a pull request's opening to its merge, as a flow wait beside the owner-decision, slot and proof-to-activation waits. Pure: the pull requests, the window and the as-of time come in; nothing is read from GitHub, the clock or the ledger.
import type { Span } from "./intervals.js";

/**
 * The safety patterns whose change merges without an owner's approval: the two-way doors (plan 18). Any other pattern, and no declared pattern, is read as not a two-way door.
 */
export const TWO_WAY_PATTERNS = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "expand-contract",
] as const;

const HOUR_MS = 3_600_000;

/** One pull request as the PR wait reads it: its opening, its close or merge, and the safety pattern its body declares. */
export interface PrWaitPull {
  number: number;
  createdAt: Date;
  /** Set when the pull request closed, merged or not. */
  closedAt?: Date;
  /** Set when the pull request merged. */
  mergedAt?: Date;
  /** The safety pattern its body declares; undefined when it declares none. */
  safetyPattern?: string;
}

/** The percentiles of hours over one group of pull requests; each null when the group is empty. */
export interface HoursPercentiles {
  count: number;
  p50Hours: number | null;
  p75Hours: number | null;
  p90Hours: number | null;
}

/** One open pull request, aged to the window's end, and whether it is a two-way door. */
export interface OpenPull {
  number: number;
  ageHours: number;
  twoWay: boolean;
}

/** The open pull requests at the window's end: the split, and each one by age, oldest first. */
export interface OpenFigures {
  count: number;
  twoWay: number;
  notTwoWay: number;
  /** The oldest open pull request; null when none is open. */
  oldest: OpenPull | null;
  byAge: OpenPull[];
}

export interface PrWait {
  /** Each merged pull request's span from its opening to its merge, clipped to the window's start: the row's resolved spans. */
  resolved: Span[];
  /** Each open pull request's span from its opening to the window's end, clipped to the window's start: the row's open spans. */
  open: Span[];
  /** The hours from opening to merge over the merged pull requests in the window, all and split by two-way door. */
  merged: {
    all: HoursPercentiles;
    twoWay: HoursPercentiles;
    notTwoWay: HoursPercentiles;
  };
  openPulls: OpenFigures;
}

const TWO_WAY = new Set<string>(TWO_WAY_PATTERNS);

const isTwoWay = (pattern: string | undefined): boolean =>
  pattern !== undefined && TWO_WAY.has(pattern);

/** The nearest-rank percentile of sorted values: the one at rank ceil(q × n); null for none. */
function percentile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) {
    return null;
  }
  const rank = Math.max(Math.ceil(q * sorted.length), 1);
  const value = sorted[rank - 1];
  return value === undefined ? null : value;
}

/** The count and the p50, p75 and p90 of a group's hours. */
function percentilesOf(hours: number[]): HoursPercentiles {
  const sorted = [...hours].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50Hours: percentile(sorted, 0.5),
    p75Hours: percentile(sorted, 0.75),
    p90Hours: percentile(sorted, 0.9),
  };
}

/** Whether the pull request is open at an instant: opened by then, and neither closed nor merged by then. */
function openAt(pull: PrWaitPull, at: number): boolean {
  return (
    pull.createdAt.getTime() <= at &&
    (pull.closedAt === undefined || pull.closedAt.getTime() > at) &&
    (pull.mergedAt === undefined || pull.mergedAt.getTime() > at)
  );
}

/** A span from `from` to `to`, cut to start no earlier than the window; undefined when nothing of it is left. */
function clipped(window: Span, from: number, to: number): Span | undefined {
  const start = Math.max(from, window[0]);
  return to > start ? [start, to] : undefined;
}

/** The PR wait over one window: the merged pull requests' hours from opening to merge, and the open ones by age, read as of the window's end. */
export function prWaitOf(
  pulls: PrWaitPull[],
  window: Span,
  asOf: Date,
): PrWait {
  const end = Math.min(window[1], asOf.getTime());
  const merged = pulls.filter(
    (pull): pull is PrWaitPull & { mergedAt: Date } =>
      pull.mergedAt !== undefined &&
      pull.mergedAt.getTime() >= window[0] &&
      pull.mergedAt.getTime() <= end,
  );
  const open = pulls.filter((pull) => openAt(pull, end));
  const hoursOf = (pull: PrWaitPull & { mergedAt: Date }) =>
    (pull.mergedAt.getTime() - pull.createdAt.getTime()) / HOUR_MS;
  const twoWayMerged = merged.filter((pull) => isTwoWay(pull.safetyPattern));
  const notTwoWayMerged = merged.filter(
    (pull) => !isTwoWay(pull.safetyPattern),
  );
  const byAge: OpenPull[] = open
    .map((pull) => ({
      number: pull.number,
      ageHours: (end - pull.createdAt.getTime()) / HOUR_MS,
      twoWay: isTwoWay(pull.safetyPattern),
    }))
    .sort((a, b) => b.ageHours - a.ageHours || a.number - b.number);
  const resolved = merged
    .map((pull) =>
      clipped(window, pull.createdAt.getTime(), pull.mergedAt.getTime()),
    )
    .filter((span): span is Span => span !== undefined);
  const openSpans = open
    .map((pull) => clipped(window, pull.createdAt.getTime(), end))
    .filter((span): span is Span => span !== undefined);
  return {
    resolved,
    open: openSpans,
    merged: {
      all: percentilesOf(merged.map(hoursOf)),
      twoWay: percentilesOf(twoWayMerged.map(hoursOf)),
      notTwoWay: percentilesOf(notTwoWayMerged.map(hoursOf)),
    },
    openPulls: {
      count: byAge.length,
      twoWay: byAge.filter((pull) => pull.twoWay).length,
      notTwoWay: byAge.filter((pull) => !pull.twoWay).length,
      oldest: byAge[0] ?? null,
      byAge,
    },
  };
}
