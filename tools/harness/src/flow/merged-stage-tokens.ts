import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import { time } from "./github-waits.js";
import {
  countsBefore,
  tokenSession,
  type MergedTokensOptions,
} from "./merged-tokens.js";
import {
  DEFAULT_MERGED_TRAILING_DAYS,
  mergedIn,
  trailingBefore,
} from "./merged-span.js";
import type { Span } from "./scope.js";
import { tokenStageResolver } from "./stage-of.js";
import { STAGES, type Stage } from "./stages.js";

export type StageTokens = Record<Stage, number>;

export type StageFigure =
  | {
      status: "ok";
      merged: number;
      perMerged: StageTokens;
    }
  | {
      status: "insufficient merged changes";
      merged: number;
      needed: number;
    };

export interface TokensByStagePerMergedChange {
  trailingDays: number;
  minMergedChanges: number;
  current: StageFigure;
  trailingAverage: StageFigure;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

const zeroStages = (): StageTokens =>
  Object.fromEntries(STAGES.map((stage) => [stage, 0])) as StageTokens;

function stageOfSessions(
  events: LedgerEvent[],
  stageOf: (event: LedgerEvent) => Stage,
): Map<string, Stage> {
  const latest = new Map<string, { at: number; stage: Stage }>();
  for (const event of events) {
    if (event.kind !== "token.usage" || event.tokens === undefined) {
      continue;
    }
    const session = tokenSession(event);
    const seen = latest.get(session);
    const at = time(event);
    if (seen === undefined || at >= seen.at) {
      latest.set(session, { at, stage: stageOf(event) });
    }
  }
  return new Map([...latest].map(([session, v]) => [session, v.stage]));
}

function stageTokensIn(events: LedgerEvent[], span: Span): StageTokens {
  const stages = stageOfSessions(events, tokenStageResolver(events));
  const end = countsBefore(events, span[1]);
  const start = countsBefore(events, span[0]);
  const totals = zeroStages();
  for (const [session, tokens] of end) {
    const stage = stages.get(session);
    if (stage !== undefined) {
      totals[stage] += tokens - (start.get(session) ?? 0);
    }
  }
  return totals;
}

function figureIn(
  events: LedgerEvent[],
  span: Span,
  minMergedChanges: number,
): StageFigure {
  const merged = mergedIn(events, span);
  if (merged < minMergedChanges) {
    return {
      status: "insufficient merged changes",
      merged,
      needed: minMergedChanges,
    };
  }
  const tokens = stageTokensIn(events, span);
  const perMerged = zeroStages();
  for (const stage of STAGES) {
    perMerged[stage] = round(tokens[stage] / merged);
  }
  return { status: "ok", merged, perMerged };
}

export function tokensByStage(
  events: LedgerEvent[],
  window: Span,
): StageTokens {
  return stageTokensIn(events, window);
}

export function tokensByStagePerMergedChange(
  events: LedgerEvent[],
  window: Span,
  { trailingDays, minMergedChanges, asOf }: MergedTokensOptions,
): TokensByStagePerMergedChange {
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

export function mergedChangeStageTokens(
  events: LedgerEvent[],
  window: Span,
  { asOf, cost = {} }: { asOf: Date; cost?: Partial<CostOptions> },
): TokensByStagePerMergedChange {
  return tokensByStagePerMergedChange(events, window, {
    trailingDays: DEFAULT_MERGED_TRAILING_DAYS,
    minMergedChanges: { ...DEFAULT_COST, ...cost }.minMergedChanges,
    asOf,
  });
}
