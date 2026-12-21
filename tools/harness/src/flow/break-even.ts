import type { LedgerEvent } from "../ledger/index.js";
import { reworkByChange } from "./change-rework.js";
import type { Span } from "./scope.js";
import { median } from "./wip.js";
import { SONNET_TIERS } from "./writer-arms.js";
import {
  tierDollarsIn,
  tiersDollarsIn,
  writerDollarsIn,
  type InsufficientPrices,
} from "./writer-attribution.js";
import { MODEL_PRICES } from "./writer-prices.js";

const HAIKU = "claude-haiku-5-5";
const SONNET_POOL = { tier: "claude-sonnet-5-5", tiers: SONNET_TIERS };

export interface CostGroup {
  changes: number;
  median: number | null;
}

export interface BreakEvenFigures {
  needed: number;
  haiku: {
    tier: string;
    mergedChanges: number;
    noRework: CostGroup;
    oneRound: CostGroup;
  };
  sonnet: {
    tier: string;
    tiers: readonly string[];
    mergedChanges: number;
    median: number;
  };
}

export type BreakEven =
  | {
      status: "ok";
      needed: number;
      haiku: BreakEvenFigures["haiku"];
      sonnet: BreakEvenFigures["sonnet"];
      costPerReworkRound: number;
      reworkRoundsPerMergedChange: number;
    }
  | ({ status: "not read"; reason: string } & BreakEvenFigures)
  | {
      status: "insufficient merged changes";
      needed: number;
      haiku: { tier: string; mergedChanges: number };
      sonnet: { tier: string; tiers: readonly string[]; mergedChanges: number };
    }
  | InsufficientPrices;

export const NO_BREAK_EVEN: BreakEven = {
  status: "insufficient merged changes",
  needed: 5,
  haiku: { tier: HAIKU, mergedChanges: 0 },
  sonnet: { ...SONNET_POOL, mergedChanges: 0 },
};

const round = (value: number) => Math.round(value * 10_000) / 10_000;

const group = (totals: number[]): CostGroup => {
  const middle = median(totals);
  return {
    changes: totals.length,
    median: middle === null ? null : round(middle),
  };
};

export function breakEvenIn(
  events: LedgerEvent[],
  span: Span,
  needed: number,
): BreakEven {
  const dollars = writerDollarsIn(events, span, MODEL_PRICES);
  const haikus = dollars.changes.filter((c) => c.tier === HAIKU);
  const sonnets = dollars.changes.filter((c) =>
    SONNET_TIERS.includes(c.tier ?? ""),
  );
  const haikuDollars = tierDollarsIn(dollars, HAIKU);
  const sonnetDollars = tiersDollarsIn(dollars, SONNET_TIERS);
  const short = (n: number) => n < needed || n === 0;
  if (
    short(haikus.length) ||
    short(sonnets.length) ||
    haikuDollars === null ||
    sonnetDollars === null
  ) {
    return {
      status: "insufficient merged changes",
      needed,
      haiku: { tier: HAIKU, mergedChanges: haikus.length },
      sonnet: { ...SONNET_POOL, mergedChanges: sonnets.length },
    };
  }
  const unpriced = [haikuDollars, sonnetDollars].flatMap((d) =>
    "status" in d ? d.models : [],
  );
  if ("status" in haikuDollars || "status" in sonnetDollars) {
    return {
      status: "insufficient prices",
      models: [...new Set(unpriced)].sort(),
    };
  }
  const shared =
    (dollars.shared.judge + dollars.shared.orchestrate) /
    dollars.changes.length;
  const rework = reworkByChange(events);
  const totalsWith = (rounds: number) =>
    haikus
      .filter((c) => (rework.get(c.number) ?? 0) === rounds)
      .map((c) => (c.writer ?? 0) + c.reviewer + shared);
  const noRework = group(totalsWith(0));
  const oneRound = group(totalsWith(1));
  const figures: BreakEvenFigures = {
    needed,
    haiku: { tier: HAIKU, mergedChanges: haikus.length, noRework, oneRound },
    sonnet: {
      ...SONNET_POOL,
      mergedChanges: sonnets.length,
      median: sonnetDollars.median,
    },
  };
  const read = readBreakEven(noRework, oneRound, sonnetDollars.median);
  if ("reason" in read) {
    return { status: "not read", reason: read.reason, ...figures };
  }
  return {
    status: "ok",
    needed,
    haiku: figures.haiku,
    sonnet: figures.sonnet,
    ...read,
  };
}

function readBreakEven(
  noRework: CostGroup,
  oneRound: CostGroup,
  sonnetMedian: number,
):
  | { costPerReworkRound: number; reworkRoundsPerMergedChange: number }
  | { reason: string } {
  if (noRework.median === null) {
    return { reason: "no Haiku change without rework" };
  }
  if (oneRound.median === null) {
    return { reason: "no Haiku change with one rework round" };
  }
  const costPerRound = oneRound.median - noRework.median;
  if (costPerRound <= 0) {
    return { reason: "a rework round does not add to Haiku's median cost" };
  }
  if (sonnetMedian < noRework.median) {
    return {
      reason: "Haiku's median without rework is above Sonnet's median",
    };
  }
  return {
    costPerReworkRound: round(costPerRound),
    reworkRoundsPerMergedChange: round(
      (sonnetMedian - noRework.median) / costPerRound,
    ),
  };
}
