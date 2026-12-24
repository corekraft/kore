import type { Span } from "./intervals.js";

export const TWO_WAY_PATTERNS = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "expand-contract",
  "staged-release",
] as const;

const HOUR_MS = 3_600_000;

export interface PrWaitPull {
  number: number;
  createdAt: Date;
  closedAt?: Date;
  mergedAt?: Date;
  safetyPattern?: string;
}

export interface HoursPercentiles {
  count: number;
  p50Hours: number | null;
  p75Hours: number | null;
  p90Hours: number | null;
}

export interface OpenPull {
  number: number;
  ageHours: number;
  twoWay: boolean;
}

export interface OpenFigures {
  count: number;
  twoWay: number;
  notTwoWay: number;
  oldest: OpenPull | null;
  byAge: OpenPull[];
}

export interface PrWait {
  resolved: Span[];
  open: Span[];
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

function percentile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) {
    return null;
  }
  const rank = Math.max(Math.ceil(q * sorted.length), 1);
  const value = sorted[rank - 1];
  return value === undefined ? null : value;
}

function percentilesOf(hours: number[]): HoursPercentiles {
  const sorted = [...hours].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50Hours: percentile(sorted, 0.5),
    p75Hours: percentile(sorted, 0.75),
    p90Hours: percentile(sorted, 0.9),
  };
}

function openAt(pull: PrWaitPull, at: number): boolean {
  return (
    pull.createdAt.getTime() <= at &&
    (pull.closedAt === undefined || pull.closedAt.getTime() > at) &&
    (pull.mergedAt === undefined || pull.mergedAt.getTime() > at)
  );
}

function clipped(window: Span, from: number, to: number): Span | undefined {
  const start = Math.max(from, window[0]);
  return to > start ? [start, to] : undefined;
}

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
