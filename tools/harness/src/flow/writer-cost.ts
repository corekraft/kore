import type { LedgerEvent } from "../ledger/index.js";
import { DEFAULT_COST, type CostOptions } from "./cost.js";
import {
  DEFAULT_MERGED_TRAILING_DAYS,
  mergedIn,
  trailingBefore,
} from "./merged-span.js";
import { inWindow, type Span } from "./scope.js";
import {
  latestResults,
  MAIN_SESSION_MODEL,
  sendsIn,
  weightedTokensIn,
} from "./writer-usage.js";
import {
  MODEL_PRICES,
  PRICES_AS_OF,
  type ModelPrice,
} from "./writer-prices.js";
import {
  sharedFigure,
  tierDollarsIn,
  writerDollarsIn,
  type InsufficientPrices,
  type TierDollars,
  type WriterDollars,
} from "./writer-attribution.js";
import {
  NO_TIER_FIELDS,
  tierJoinsIn,
  type PricedLaunch,
  type TierFigureFields,
} from "./writer-tier-figures.js";

export type SharedDollars =
  { dollars: number; dollarsPerMergedChange: number } | InsufficientPrices;

export const RELAUNCH_LIMIT =
  "A relaunch on a new session with no idea stamp cannot be joined to the first launch: its merged change takes the relaunch's tier, not the first launch's.";

export interface WriterTierFigure extends TierFigureFields {
  sessions: number;
  weightedTokens: number;
  mergedChanges: number;
  perMergedChangeByTier: number | null;
  followUpsPerSession: number | null;
  finished: number;
  blocked: number;
  blockedShare: number | null;
  perMergedChangeDollars: TierDollars | InsufficientPrices | null;
}

export type WriterCostFigure =
  | {
      status: "ok";
      merged: number;
      unjoinable: number;
      relaunchLimit: string;
      orchestrate: {
        weightedTokens: number;
        model: string;
        basis: WriterDollars["shared"]["orchestrateBasis"]["basis"];
        recordedModels: string[];
        assumedTokens: number;
      } & SharedDollars;
      judge: SharedDollars;
      unmergedWriterSessions: number;
      tiers: Record<string, WriterTierFigure>;
    }
  | {
      status: "insufficient merged changes";
      merged: number;
      needed: number;
    };

export interface WriterCost {
  pricesAsOf: string;
  trailingDays: number;
  minMergedChanges: number;
  current: WriterCostFigure;
  trailingAverage: WriterCostFigure;
}

export interface WriterCostOptions {
  trailingDays: number;
  minMergedChanges: number;
  asOf: Date;
  prices?: Readonly<Record<string, ModelPrice>>;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

interface TierInputs {
  weighted: number;
  sends: number;
  mergedChanges: number;
}

function tierFigure(
  launches: PricedLaunch[],
  results: Map<string, { at: number; result: string | undefined }>,
  inputs: TierInputs,
  dollars: TierDollars | InsufficientPrices | null,
  fields: TierFigureFields,
): WriterTierFigure {
  const { weighted, sends, mergedChanges } = inputs;
  const finished = launches.filter(
    (l) => l.agent !== undefined && results.has(l.agent),
  );
  const blocked = finished.filter(
    (l) => results.get(l.agent as string)?.result === "blocked",
  );
  return {
    sessions: launches.length,
    weightedTokens: round(weighted),
    mergedChanges,
    perMergedChangeByTier:
      mergedChanges === 0 ? null : round(weighted / mergedChanges),
    followUpsPerSession:
      launches.length === 0 ? null : round(sends / launches.length),
    finished: finished.length,
    blocked: blocked.length,
    blockedShare:
      finished.length === 0 ? null : round(blocked.length / finished.length),
    perMergedChangeDollars: dollars,
    ...fields,
  };
}

function figureIn(
  events: LedgerEvent[],
  span: Span,
  minMergedChanges: number,
  prices: Readonly<Record<string, ModelPrice>>,
): WriterCostFigure {
  const merged = mergedIn(events, span);
  if (merged < minMergedChanges) {
    return {
      status: "insufficient merged changes",
      merged,
      needed: minMergedChanges,
    };
  }
  const { byTier, orchestrate, spent } = weightedTokensIn(events, span);
  const sends = sendsIn(events, span);
  const results = latestResults(events, span[1]);
  const tiersKeys = Object.keys(MODEL_PRICES);
  const joins = tierJoinsIn(events, span, tiersKeys);
  const dollars = writerDollarsIn(events, span, prices);
  const launches = joins.launches.filter(
    (l) =>
      inWindow(span, l.at) || (l.agent !== undefined && spent.has(l.agent)),
  );
  const tiers = Object.fromEntries(
    tiersKeys.map((tier) => [
      tier,
      tierFigure(
        launches.filter((l) => l.tier === tier),
        results,
        {
          weighted: byTier.get(tier) ?? 0,
          sends: sends.get(tier) ?? 0,
          mergedChanges: joins.joined.get(tier) ?? 0,
        },
        tierDollarsIn(dollars, tier),
        joins.figures.get(tier) ?? NO_TIER_FIELDS,
      ),
    ]),
  );
  return {
    status: "ok",
    merged,
    unjoinable: joins.unjoinable,
    relaunchLimit: RELAUNCH_LIMIT,
    orchestrate: {
      weightedTokens: round(orchestrate),
      model: MAIN_SESSION_MODEL,
      basis: dollars.shared.orchestrateBasis.basis,
      recordedModels: dollars.shared.orchestrateBasis.recordedModels,
      assumedTokens: dollars.shared.orchestrateBasis.assumedTokens,
      ...sharedFigure(
        dollars.shared.orchestrate,
        dollars.shared.orchestrateUnpriced,
        merged,
      ),
    },
    judge: sharedFigure(
      dollars.shared.judge,
      dollars.shared.judgeUnpriced,
      merged,
    ),
    unmergedWriterSessions: dollars.unmergedWriterSessions,
    tiers,
  };
}

export function writerCost(
  events: LedgerEvent[],
  window: Span,
  {
    trailingDays,
    minMergedChanges,
    asOf,
    prices = MODEL_PRICES,
  }: WriterCostOptions,
): WriterCost {
  return {
    pricesAsOf: PRICES_AS_OF,
    trailingDays,
    minMergedChanges,
    current: figureIn(events, window, minMergedChanges, prices),
    trailingAverage: figureIn(
      events,
      trailingBefore(window, trailingDays, asOf),
      minMergedChanges,
      prices,
    ),
  };
}

export function mergedChangeWriterCost(
  events: LedgerEvent[],
  window: Span,
  { asOf, cost = {} }: { asOf: Date; cost?: Partial<CostOptions> },
): WriterCost {
  return writerCost(events, window, {
    trailingDays: DEFAULT_MERGED_TRAILING_DAYS,
    minMergedChanges: { ...DEFAULT_COST, ...cost }.minMergedChanges,
    asOf,
  });
}
