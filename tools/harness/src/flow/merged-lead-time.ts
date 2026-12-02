import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import { time } from "./github-waits.js";
import {
  DEFAULT_MERGED_TRAILING_DAYS,
  mergedIn,
  trailingBefore,
} from "./merged-span.js";
import { inWindow, type Span } from "./scope.js";
import { median } from "./wip.js";

export type LeadTimeFigure =
  | {
      status: "ok";
      merged: number;
      measured: number;
      medianSeconds: number;
    }
  | {
      status: "insufficient merged changes";
      merged: number;
      measured: number;
      needed: number;
    };

export interface LeadTimePerMergedChange {
  trailingDays: number;
  minMergedChanges: number;
  current: LeadTimeFigure;
  trailingAverage: LeadTimeFigure;
}

export interface MergedLeadTimeOptions {
  trailingDays: number;
  minMergedChanges: number;
  asOf: Date;
}

function openingsOf(events: LedgerEvent[]): Map<number, number> {
  const opened = new Map<number, number>();
  for (const e of events) {
    if (e.kind !== "pr.opened" || e.number === undefined) {
      continue;
    }
    const at = time(e);
    const seen = opened.get(e.number);
    if (seen === undefined || at < seen) {
      opened.set(e.number, at);
    }
  }
  return opened;
}

function leadSeconds(
  merged: LedgerEvent,
  openings: Map<number, number>,
): number | undefined {
  const opened =
    (merged.number === undefined ? undefined : openings.get(merged.number)) ??
    (merged.openedAt === undefined ? undefined : Date.parse(merged.openedAt));
  return opened === undefined ? undefined : (time(merged) - opened) / 1000;
}

function figureIn(
  events: LedgerEvent[],
  span: Span,
  minMergedChanges: number,
): LeadTimeFigure {
  const openings = openingsOf(events);
  const seconds = events
    .filter((e) => e.kind === "pr.merged" && inWindow(span, time(e)))
    .map((e) => leadSeconds(e, openings))
    .filter((s): s is number => s !== undefined);
  const merged = mergedIn(events, span);
  const needed = Math.max(minMergedChanges, 1);
  const medianSeconds = median(seconds);
  if (medianSeconds === null || seconds.length < needed) {
    return {
      status: "insufficient merged changes",
      merged,
      measured: seconds.length,
      needed,
    };
  }
  return {
    status: "ok",
    merged,
    measured: seconds.length,
    medianSeconds: Math.round(medianSeconds),
  };
}

export function leadTimePerMergedChange(
  events: LedgerEvent[],
  window: Span,
  { trailingDays, minMergedChanges, asOf }: MergedLeadTimeOptions,
): LeadTimePerMergedChange {
  return {
    trailingDays,
    minMergedChanges,
    current: figureIn(events, window, minMergedChanges),
    trailingAverage: figureIn(
      events,
      trailingBefore(window, trailingDays, asOf),
      minMergedChanges,
    ),
  };
}

export function mergedChangeLeadTime(
  events: LedgerEvent[],
  window: Span,
  { asOf, cost = {} }: { asOf: Date; cost?: Partial<CostOptions> },
): LeadTimePerMergedChange {
  return leadTimePerMergedChange(events, window, {
    trailingDays: DEFAULT_MERGED_TRAILING_DAYS,
    minMergedChanges: { ...DEFAULT_COST, ...cost }.minMergedChanges,
    asOf,
  });
}
