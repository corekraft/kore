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

export interface InsufficientPrices {
  status: "insufficient prices";
  models: string[];
}

export interface MergedChangeDollars {
  number: number;
  tier: string | undefined;
  writer: number | undefined;
  reviewer: number;
  unpriced: string[];
}

export interface WriterDollars {
  changes: MergedChangeDollars[];
  shared: {
    judge: number;
    orchestrate: number;
    judgeUnpriced: string[];
    orchestrateUnpriced: string[];
    orchestrateBasis: Pick<
      OrchestrateDollars,
      "basis" | "recordedModels" | "assumedTokens"
    >;
  };
  unmergedWriterSessions: number;
}

export interface TierDollars {
  writer: number;
  reviewer: number;
  judge: number;
  orchestrate: number;
  allIn: number;
  median: number;
}

type Merge = { number: number; at: number };

const round = (value: number) => Math.round(value * 10_000) / 10_000;

const unique = (names: string[]) => [...new Set(names)].sort();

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

function dollarsOf(spend: SessionSpend | undefined, prices: PriceTable) {
  return spend === undefined
    ? { dollars: 0, unpriced: [] }
    : priceModels([...spend.byModel], prices);
}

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

interface ChangeContext {
  linked: Map<number, string>;
  launches: PricedLaunch[];
  prices: PriceTable;
  spendAt: (session: string, at: number) => SessionSpend | undefined;
  count: Map<string, number>;
  last: Map<string, number>;
}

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

export function tierDollarsIn(
  dollars: WriterDollars,
  tier: string,
): TierDollars | InsufficientPrices | null {
  return tiersDollarsIn(dollars, [tier]);
}

export function tiersDollarsIn(
  dollars: WriterDollars,
  tiers: readonly string[],
): TierDollars | InsufficientPrices | null {
  const joined = dollars.changes.filter((c) => tiers.includes(c.tier ?? ""));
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

export function sharedFigure(
  value: number,
  unpriced: string[],
  merged: number,
): { dollars: number; dollarsPerMergedChange: number } | InsufficientPrices {
  return unpriced.length > 0
    ? { status: "insufficient prices", models: unpriced }
    : { dollars: round(value), dollarsPerMergedChange: round(value / merged) };
}
