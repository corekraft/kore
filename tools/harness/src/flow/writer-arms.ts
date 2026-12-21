import type { LedgerEvent } from "../ledger/index.js";
import { bootstrapDifferenceInterval } from "./bootstrap-interval.js";
import {
  exclusionOf,
  windowEffortOf,
  type Exclusion,
  type LaunchRecord,
  type WindowEffort,
} from "./randomized-launches.js";
import type { Span } from "./scope.js";
import { armGuards, type ArmGuards } from "./writer-arm-guards.js";
import { launchOfLinked, linkedAgents, pricedLaunches } from "./writer-join.js";
import {
  writerDollarsIn,
  type MergedChangeDollars,
} from "./writer-attribution.js";
import type { PriceTable } from "./writer-dollars.js";

export const ARM_TIERS = {
  haiku: "claude-haiku-5-5",
  sonnet: "claude-sonnet-5-5",
} as const;

export const SONNET_TIERS: readonly string[] = [
  "claude-sonnet-5-5",
  "claude-sonnet-5-6",
];

export const ARM_SEED = 20261117;
export const ARM_RESAMPLES = 2000;
export const ARM_CONFIDENCE = 0.95;
export const UNKNOWN_EFFORT = "unknown";

export interface ArmSide extends ArmGuards {
  tier: string;
  tiers: readonly string[];
  mergedChanges: number;
  allInPerMergedChange: number | null;
  effort: Record<string, number>;
}

interface ArmRowBase {
  label: string | null;
  haiku: ArmSide;
  sonnet: ArmSide;
}

export type ArmRow = ArmRowBase &
  (
    | {
        status: "ok";
        difference: number;
        interval: { low: number; high: number };
      }
    | {
        status: "insufficient merged changes";
        needed: number;
      }
    | {
        status: "insufficient prices";
        models: string[];
      }
  );

export interface WriterArms {
  seed: number;
  resamples: number;
  confidence: number;
  minMergedChanges: number;
  windowEffort: WindowEffort;
  excluded: Record<Exclusion, number>;
  unlabelled: number;
  overall: ArmRow;
  strata: ArmRow[];
}

export interface WriterArmsOptions {
  minMergedChanges: number;
  seed?: number;
  resamples?: number;
  confidence?: number;
  windowEffort?: string;
}

interface ArmChange {
  number: number;
  tier: string;
  agent: string;
  total: number;
  unpriced: string[];
  effort: string;
  labels: string[];
  launch: LaunchRecord;
}

interface Context {
  events: LedgerEvent[];
  span: Span;
  settings: Required<Omit<WriterArmsOptions, "windowEffort">>;
}

const round = (value: number) => Math.round(value * 10_000) / 10_000;

const unique = (names: string[]) => [...new Set(names)].sort();

const mean = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;

function labelsBySession(events: LedgerEvent[]): Map<string, string[]> {
  const labels = new Map<string, string[]>();
  for (const e of events) {
    if (
      e.kind !== "session.labelled" ||
      e.session === undefined ||
      e.label === undefined
    ) {
      continue;
    }
    const list = labels.get(e.session);
    if (list) {
      list.push(e.label);
    } else {
      labels.set(e.session, [e.label]);
    }
  }
  return labels;
}

function armChangesIn(
  events: LedgerEvent[],
  span: Span,
  prices: PriceTable,
): ArmChange[] {
  const dollars = writerDollarsIn(events, span, prices);
  const merged = dollars.changes.length;
  const shared =
    merged === 0
      ? 0
      : (dollars.shared.judge + dollars.shared.orchestrate) / merged;
  const sharedUnpriced = [
    ...dollars.shared.judgeUnpriced,
    ...dollars.shared.orchestrateUnpriced,
  ];
  const linked = linkedAgents(events);
  const launches = pricedLaunches(events);
  const labels = labelsBySession(events);
  return dollars.changes.flatMap((c: MergedChangeDollars): ArmChange[] => {
    const agent = linked.get(c.number);
    if (agent === undefined || c.tier === undefined) {
      return [];
    }
    const launch = launchOfLinked(launches, agent);
    if (launch === undefined) {
      return [];
    }
    return [
      {
        number: c.number,
        tier: c.tier,
        agent,
        total: (c.writer ?? 0) + c.reviewer + shared,
        unpriced: unique([...c.unpriced, ...sharedUnpriced]),
        effort: launch.effort ?? UNKNOWN_EFFORT,
        labels: unique(labels.get(agent) ?? []),
        launch,
      },
    ];
  });
}

function effortsOf(members: ArmChange[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const m of members) {
    counts[m.effort] = (counts[m.effort] ?? 0) + 1;
  }
  return Object.fromEntries(
    Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)),
  );
}

function sideOf(
  tier: string,
  tiers: readonly string[],
  members: ArmChange[],
  { events, span }: Context,
): ArmSide {
  const n = members.length;
  const priced = members.every((m) => m.unpriced.length === 0);
  return {
    tier,
    tiers: [...tiers],
    mergedChanges: n,
    allInPerMergedChange:
      n === 0 || !priced ? null : round(mean(members.map((m) => m.total))),
    effort: effortsOf(members),
    ...armGuards(
      events,
      span,
      members.map((m) => m.number),
      unique(members.map((m) => m.agent)),
    ),
  };
}

function rowOf(
  label: string | null,
  arms: { haiku: ArmChange[]; sonnet: ArmChange[] },
  context: Context,
): ArmRow {
  const { haiku, sonnet } = arms;
  const { minMergedChanges, seed, resamples, confidence } = context.settings;
  const base = {
    label,
    haiku: sideOf(ARM_TIERS.haiku, [ARM_TIERS.haiku], haiku, context),
    sonnet: sideOf(ARM_TIERS.sonnet, SONNET_TIERS, sonnet, context),
  };
  const floor = Math.max(minMergedChanges, 1);
  if (haiku.length < floor || sonnet.length < floor) {
    return {
      ...base,
      status: "insufficient merged changes",
      needed: minMergedChanges,
    };
  }
  const models = unique([...haiku, ...sonnet].flatMap((m) => m.unpriced));
  if (models.length > 0) {
    return { ...base, status: "insufficient prices", models };
  }
  const first = haiku.map((m) => m.total);
  const second = sonnet.map((m) => m.total);
  const interval = bootstrapDifferenceInterval(first, second, {
    seed,
    resamples,
    confidence,
  });
  return {
    ...base,
    status: "ok",
    difference: round(mean(first) - mean(second)),
    interval: { low: round(interval.low), high: round(interval.high) },
  };
}

export function writerArmsIn(
  events: LedgerEvent[],
  span: Span,
  prices: PriceTable,
  options: WriterArmsOptions,
): WriterArms {
  const { windowEffort: given, ...rest } = options;
  const settings = {
    seed: ARM_SEED,
    resamples: ARM_RESAMPLES,
    confidence: ARM_CONFIDENCE,
    ...rest,
  };
  const context: Context = { events, span, settings };
  const joined = armChangesIn(events, span, prices);
  const windowEffort = windowEffortOf(
    joined.map((c) => c.launch),
    given,
  );
  const excluded: Record<Exclusion, number> = {
    differentEffort: 0,
    missingEffort: 0,
    notRandomized: 0,
  };
  const changes = joined.filter((c) => {
    const why = exclusionOf(c.launch, windowEffort.effort);
    if (why !== undefined) {
      excluded[why] += 1;
    }
    return (
      why === undefined &&
      (c.tier === ARM_TIERS.haiku || SONNET_TIERS.includes(c.tier))
    );
  });
  const onArm = (tier: string) => changes.filter((c) => c.tier === tier);
  const haiku = onArm(ARM_TIERS.haiku);
  const sonnet = changes.filter((c) => SONNET_TIERS.includes(c.tier));
  const labels = unique(changes.flatMap((c) => c.labels));
  return {
    seed: settings.seed,
    resamples: settings.resamples,
    confidence: settings.confidence,
    minMergedChanges: settings.minMergedChanges,
    windowEffort,
    excluded,
    unlabelled: changes.filter((c) => c.labels.length === 0).length,
    overall: rowOf(null, { haiku, sonnet }, context),
    strata: labels.map((label) =>
      rowOf(
        label,
        {
          haiku: haiku.filter((c) => c.labels.includes(label)),
          sonnet: sonnet.filter((c) => c.labels.includes(label)),
        },
        context,
      ),
    ),
  };
}
