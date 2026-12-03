import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import {
  DEFAULT_MERGED_TRAILING_DAYS,
  mergedIn,
  trailingBefore,
} from "./merged-span.js";
import { sendBacksInRange } from "./send-back-categories.js";
import type { Span } from "./scope.js";

export type SendBacksFigure =
  | {
      status: "ok";
      sendBacks: number;
      merged: number;
      perMerged: number;
    }
  | {
      status: "insufficient merged changes";
      merged: number;
      needed: number;
    };

export interface SendBacksPerMergedChange {
  trailingDays: number;
  minMergedChanges: number;
  current: SendBacksFigure;
  trailingAverage: SendBacksFigure;
}

export interface MergedSendBacksOptions {
  trailingDays: number;
  minMergedChanges: number;
  asOf: Date;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

function figureIn(
  events: LedgerEvent[],
  span: Span,
  minMergedChanges: number,
): SendBacksFigure {
  const merged = mergedIn(events, span);
  if (merged < minMergedChanges) {
    return {
      status: "insufficient merged changes",
      merged,
      needed: minMergedChanges,
    };
  }
  const sendBacks = sendBacksInRange(events, span);
  return {
    status: "ok",
    sendBacks,
    merged,
    perMerged: round(sendBacks / merged),
  };
}

export function sendBacksPerMergedChange(
  events: LedgerEvent[],
  window: Span,
  { trailingDays, minMergedChanges, asOf }: MergedSendBacksOptions,
): SendBacksPerMergedChange {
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

export function mergedChangeSendBacks(
  events: LedgerEvent[],
  window: Span,
  { asOf, cost = {} }: { asOf: Date; cost?: Partial<CostOptions> },
): SendBacksPerMergedChange {
  return sendBacksPerMergedChange(events, window, {
    trailingDays: DEFAULT_MERGED_TRAILING_DAYS,
    minMergedChanges: { ...DEFAULT_COST, ...cost }.minMergedChanges,
    asOf,
  });
}
