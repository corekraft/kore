// The dollars of each merged change in a span (#1008, spec #997), attributed as the advisor reading
// on #1008 decided, under ADR 0125 (proposed):
// - the writer: the whole-life dollars of the writer sessions that started the change (its linked
//   session and every launch sharing its idea), to the last merge of those sessions; a session linked
//   to several merged changes splits that life equally between them;
// - the reviewer: the whole-life dollars of the session named for the change's PR (pr<N>-reviewer),
//   to its merge;
// - the shared part: the judge's and orchestrating session's spend in the span, not the reviewers',
//   divided equally over every merged change in the span. The orchestrating part is the main session's
//   spend, priced per recorded model from its token.split readings, or at the assumed model where a
//   span has no reading (writer-orchestrate.ts, #1041).
// A model the price table does not price is never read as a zero: the figure that spans it is
// insufficient, and names the model.

import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";
import { tokenStageResolver } from "./stage-of.js";
import { median } from "./wip.js";
import {
  NO_COUNTS,
  priceCounts,
  readingsOf,
  spendFromReadings,
  subCounts,
  type Counts,
  type PriceTable,
  type Reading,
  type SessionSpend,
} from "./writer-dollars.js";
import {
  linkedAgents,
  pricedLaunches,
  tierOfLinked,
  writerGroup,
  type PricedLaunch,
} from "./writer-join.js";
import {
  orchestrateDollarsIn,
  type OrchestrateDollars,
} from "./writer-orchestrate.js";

/** A dollar figure the price table cannot read: a model in its span is not priced, so it is never a zero. */
export interface InsufficientPrices {
  status: "insufficient prices";
  /** The models the price table does not price, sorted, each named once. */
  models: string[];
}

/** One merged change in the span: the tier it joins to, its writer's share and its reviewer's dollars. */
export interface MergedChangeDollars {
  number: number;
  /** The tier its linked writer's first launch was on; undefined when the change joins to none. */
  tier: string | undefined;
  /** The writer sessions' share of this change; undefined when the change joins to none. */
  writer: number | undefined;
  /** The dollars of the session named for this change's PR, to its merge. */
  reviewer: number;
  /** The models this change's writer and reviewer ran on that the price table does not price. */
  unpriced: string[];
}

export interface WriterDollars {
  /** Every merged change in the span, joined or not. */
  changes: MergedChangeDollars[];
  /** The judge's and orchestrating session's spend in the span, not the reviewers', shared per change. */
  shared: {
    judge: number;
    orchestrate: number;
    /** The models the judge sessions ran on that the price table does not price. */
    judgeUnpriced: string[];
    /** The models the orchestrating spend is priced at that the table does not price, each named (#1041). */
    orchestrateUnpriced: string[];
    /** What the orchestrating spend is read from: its basis, its recorded models and its tokens with no reading (#1041). */
    orchestrateBasis: Pick<
      OrchestrateDollars,
      "basis" | "recordedModels" | "assumedTokens"
    >;
  };
  /** Writer sessions with spend before the span's end and no merged change linked to them: left out. */
  unmergedWriterSessions: number;
}

/**
 * A tier's all-in dollars per merged change (#1008): the means of each part over the tier's merged
 * changes, their sum, and the median of the per-change all-in totals. The parts do not sum to the
 * median.
 */
export interface TierDollars {
  /** The writer sessions' dollars per change, the mean over the tier's merged changes. */
  writer: number;
  /** The change's reviewer session's dollars, the mean over the tier's merged changes. */
  reviewer: number;
  /** The judge's shared share per merged change, the same for every tier. */
  judge: number;
  /** The orchestrating session's shared share per merged change, the same for every tier. */
  orchestrate: number;
  /** The sum of the four parts. */
  allIn: number;
  /** The median of the per-change all-in totals (writer, reviewer and the shared parts). */
  median: number;
}

type Merge = { number: number; at: number };

const round = (value: number) => Math.round(value * 10_000) / 10_000;

const unique = (names: string[]) => [...new Set(names)].sort();

/** Dollars of models' counts, and the models the price table does not price (their dollars are not counted). */
function priceModels(
  models: readonly (readonly [string, Counts])[],
  prices: PriceTable,
): { dollars: number; unpriced: string[] } {
  let dollars = 0;
  const unpriced: string[] = [];
  for (const [model, counts] of models) {
    const priced = priceCounts(counts, model, prices);
    if (priced === undefined) {
      unpriced.push(model);
    } else {
      dollars += priced;
    }
  }
  return { dollars, unpriced };
}

/** The dollars one session's spend is worth at the price table, each model priced at its own rates. */
function dollarsOf(spend: SessionSpend | undefined, prices: PriceTable) {
  return spend === undefined
    ? { dollars: 0, unpriced: [] }
    : priceModels([...spend.byModel], prices);
}

/** Each writer session's merged changes before the span's end: how many, and its last merge. */
function mergesBefore(
  merges: Merge[],
  span: Span,
  linked: Map<number, string>,
  launches: PricedLaunch[],
) {
  const count = new Map<string, number>();
  const last = new Map<string, number>();
  for (const merge of merges.filter((m) => m.at < span[1])) {
    const agent = linked.get(merge.number);
    const group =
      agent === undefined ? undefined : writerGroup(launches, agent);
    for (const session of group ?? []) {
      count.set(session, (count.get(session) ?? 0) + 1);
      last.set(session, Math.max(last.get(session) ?? merge.at, merge.at));
    }
  }
  return { count, last };
}

/**
 * The spend of one session up to a time, answered from that session's readings alone (#2765): the
 * readings are grouped by session once, so a query never rescans the whole ledger.
 */
function sessionSpendReader(readings: readonly Reading[]) {
  const bySession = new Map<string, Reading[]>();
  for (const reading of readings) {
    const own = bySession.get(reading.key);
    if (own === undefined) {
      bySession.set(reading.key, [reading]);
    } else {
      own.push(reading);
    }
  }
  return (session: string, at: number): SessionSpend | undefined =>
    spendFromReadings(bySession.get(session) ?? [], at + 1).get(session);
}

/** What each merged change is read against: the links, the launches, the price table and a session's spend at a time. */
interface ChangeContext {
  linked: Map<number, string>;
  launches: PricedLaunch[];
  prices: PriceTable;
  spendAt: (session: string, at: number) => SessionSpend | undefined;
  count: Map<string, number>;
  last: Map<string, number>;
}

/** Each merged change in the span: its tier, its writer's share, its reviewer's dollars and any unpriced model. */
function changesIn(
  merges: Merge[],
  span: Span,
  ctx: ChangeContext,
): MergedChangeDollars[] {
  const { linked, launches, prices, spendAt, count, last } = ctx;
  return merges
    .filter((m) => inWindow(span, m.at))
    .map((m): MergedChangeDollars => {
      const agent = linked.get(m.number);
      const group =
        agent === undefined ? undefined : writerGroup(launches, agent);
      const unpriced: string[] = [];
      let writer: number | undefined;
      if (group !== undefined) {
        writer = 0;
        for (const session of group) {
          const life = dollarsOf(
            spendAt(session, last.get(session) ?? m.at),
            prices,
          );
          writer += life.dollars / (count.get(session) ?? 1);
          for (const model of life.unpriced) {
            unpriced.push(model);
          }
        }
      }
      const reviewer = dollarsOf(
        spendAt(`pr${m.number}-reviewer`, m.at),
        prices,
      );
      for (const model of reviewer.unpriced) {
        unpriced.push(model);
      }
      return {
        number: m.number,
        tier: agent === undefined ? undefined : tierOfLinked(launches, agent),
        writer,
        reviewer: reviewer.dollars,
        unpriced: unique(unpriced),
      };
    });
}

/** The judge sessions' spend in the span: each one's growth, priced at its model. */
function judgeIn(
  start: Map<string, SessionSpend>,
  end: Map<string, SessionSpend>,
  prices: PriceTable,
): { judge: number; judgeUnpriced: string[] } {
  let judge = 0;
  const judgeUnpriced: string[] = [];
  for (const [session, spend] of end) {
    if (spend.stage !== "judge") {
      continue;
    }
    const before = start.get(session)?.byModel ?? new Map<string, Counts>();
    const grown = [...spend.byModel].map(
      ([model, counts]) =>
        [model, subCounts(counts, before.get(model) ?? NO_COUNTS)] as const,
    );
    const judged = priceModels(grown, prices);
    judge += judged.dollars;
    for (const model of judged.unpriced) {
      judgeUnpriced.push(model);
    }
  }
  return { judge, judgeUnpriced: unique(judgeUnpriced) };
}

/**
 * The dollars of the merged changes in the span and of the shared judge and orchestrating spend.
 * A model the price table does not price is named, never counted as zero.
 */
export function writerDollarsIn(
  events: LedgerEvent[],
  span: Span,
  prices: PriceTable,
): WriterDollars {
  const stageOf = tokenStageResolver(events);
  const linked = linkedAgents(events);
  const launches = pricedLaunches(events);
  const merges: Merge[] = events.flatMap((e) =>
    e.kind === "pr.merged" && e.number !== undefined
      ? [{ number: e.number, at: time(e) }]
      : [],
  );
  // The token.split readings are read once here, however many merged changes the span holds (#2765).
  const readings = readingsOf(events, stageOf);
  const spendAt = sessionSpendReader(readings);
  const start = spendFromReadings(readings, span[0]);
  const end = spendFromReadings(readings, span[1]);
  const { count, last } = mergesBefore(merges, span, linked, launches);

  const writers = new Set(
    launches
      .map((l) => l.agent)
      .filter((name): name is string => name !== undefined),
  );
  const judge = judgeIn(start, end, prices);
  const orchestrate = orchestrateDollarsIn(events, span, prices);
  return {
    changes: changesIn(merges, span, {
      linked,
      launches,
      prices,
      spendAt,
      count,
      last,
    }),
    shared: {
      judge: judge.judge,
      judgeUnpriced: judge.judgeUnpriced,
      orchestrate: orchestrate.recorded + orchestrate.assumed,
      orchestrateUnpriced: orchestrate.unpriced,
      orchestrateBasis: {
        basis: orchestrate.basis,
        recordedModels: orchestrate.recordedModels,
        assumedTokens: orchestrate.assumedTokens,
      },
    },
    unmergedWriterSessions: [...writers].filter(
      (session) => end.has(session) && !count.has(session),
    ).length,
  };
}

/**
 * A tier's all-in dollars per merged change; null with no merged change joined to the tier (never
 * zero); insufficient prices when a joined change or the shared spend ran on an unpriced model. The
 * shared parts are divided by every merged change in the span, joined or not.
 */
export function tierDollarsIn(
  dollars: WriterDollars,
  tier: string,
): TierDollars | InsufficientPrices | null {
  const joined = dollars.changes.filter((c) => c.tier === tier);
  if (joined.length === 0) {
    return null;
  }
  const models = unique([
    ...joined.flatMap((c) => c.unpriced),
    ...dollars.shared.judgeUnpriced,
    ...dollars.shared.orchestrateUnpriced,
  ]);
  if (models.length > 0) {
    return { status: "insufficient prices", models };
  }
  const merged = dollars.changes.length;
  const judge = dollars.shared.judge / merged;
  const orchestrate = dollars.shared.orchestrate / merged;
  const mean = (values: number[]) =>
    values.reduce((sum, v) => sum + v, 0) / values.length;
  const writer = mean(joined.map((c) => c.writer ?? 0));
  const reviewer = mean(joined.map((c) => c.reviewer));
  const totals = joined.map(
    (c) => (c.writer ?? 0) + c.reviewer + judge + orchestrate,
  );
  const middle = median(totals);
  if (middle === null) {
    return null;
  }
  return {
    writer: round(writer),
    reviewer: round(reviewer),
    judge: round(judge),
    orchestrate: round(orchestrate),
    allIn: round(writer + reviewer + judge + orchestrate),
    median: round(middle),
  };
}

/** A shared part of the figure per merged change, or insufficient prices when its span ran on an unpriced model. */
export function sharedFigure(
  value: number,
  unpriced: string[],
  merged: number,
): { dollars: number; dollarsPerMergedChange: number } | InsufficientPrices {
  return unpriced.length > 0
    ? { status: "insufficient prices", models: unpriced }
    : { dollars: round(value), dollarsPerMergedChange: round(value / merged) };
}
