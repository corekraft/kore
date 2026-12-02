import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
export {
  judgmentContexts,
  type JudgmentContexts,
} from "./judgment-contexts.js";
import { time } from "./github-waits.js";
import { type Span } from "./scope.js";
import {
  DEFAULT_MERGED_TRAILING_DAYS,
  mergedIn,
  trailingBefore,
} from "./merged-span.js";

export type MergedFigure =
  | {
      status: "ok";
      tokens: number;
      merged: number;
      perMerged: number;
    }
  | {
      status: "insufficient merged changes";
      merged: number;
      needed: number;
    };

export interface TokensPerMergedChange {
  trailingDays: number;
  minMergedChanges: number;
  current: MergedFigure;
  trailingAverage: MergedFigure;
}

export interface MergedTokensOptions {
  trailingDays: number;
  minMergedChanges: number;
  asOf: Date;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

export const tokenSession = (event: LedgerEvent): string =>
  event.session ?? event.pane ?? event.id;

export function countsBefore(
  events: LedgerEvent[],
  at: number,
): Map<string, number> {
  const latest = new Map<string, { at: number; tokens: number }>();
  for (const event of events) {
    if (event.kind !== "token.usage" || event.tokens === undefined) {
      continue;
    }
    const t = time(event);
    if (t >= at) {
      continue;
    }
    const key = tokenSession(event);
    const seen = latest.get(key);
    if (seen === undefined || t >= seen.at) {
      latest.set(key, { at: t, tokens: event.tokens });
    }
  }
  return new Map([...latest].map(([key, v]) => [key, v.tokens]));
}

function tokensIn(events: LedgerEvent[], span: Span): number {
  const end = countsBefore(events, span[1]);
  const start = countsBefore(events, span[0]);
  let total = 0;
  for (const [session, tokens] of end) {
    total += tokens - (start.get(session) ?? 0);
  }
  return total;
}

function figureIn(
  events: LedgerEvent[],
  span: Span,
  minMergedChanges: number,
): MergedFigure {
  const merged = mergedIn(events, span);
  if (merged < minMergedChanges) {
    return {
      status: "insufficient merged changes",
      merged,
      needed: minMergedChanges,
    };
  }
  const tokens = tokensIn(events, span);
  return {
    status: "ok",
    tokens,
    merged,
    perMerged: round(tokens / merged),
  };
}

export function tokensPerMergedChange(
  events: LedgerEvent[],
  window: Span,
  { trailingDays, minMergedChanges, asOf }: MergedTokensOptions,
): TokensPerMergedChange {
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

export function mergedChangeTokens(
  events: LedgerEvent[],
  window: Span,
  { asOf, cost = {} }: { asOf: Date; cost?: Partial<CostOptions> },
): TokensPerMergedChange {
  return tokensPerMergedChange(events, window, {
    trailingDays: DEFAULT_MERGED_TRAILING_DAYS,
    minMergedChanges: { ...DEFAULT_COST, ...cost }.minMergedChanges,
    asOf,
  });
}
