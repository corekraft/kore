import type { Kind, LedgerEvent } from "../ledger/index.js";
import { roleResolver, stageResolver, type Stage } from "./stage-of.js";
import {
  firstTime,
  githubWaits,
  time,
  type GithubWait,
} from "./github-waits.js";
import { groupByIdea, select } from "./select.js";
import { chargeToil, newLife } from "./toil.js";
import { Tally, type StageTotals } from "./tally.js";
import {
  firstClosed,
  COST_KINDS,
  frictionMetrics,
  DEFAULT_HOST_DAYS,
  guardBlocks,
  hostPressure,
  questionFigures,
  type QuestionFigures,
  reviewMisses,
  type ReviewMisses,
  mergedChangeFigures,
  type ReportSettings,
  tierShares,
  ideaMetrics,
  measureAttribution,
  outcomes,
  unstampedSpawns,
  type UnstampedSpawns,
  type FinishDetection,
  type StalledPanes,
  type Attribution,
  type CostMetrics,
  type FrictionMetrics,
  type GuardBlocks,
  type GuardBlocksByRule,
  guardBlocksByRule,
  type HostPressure,
  type Outcomes,
  type LeadTime,
  type MergedChangeFigures,
} from "./idea-metrics.js";
import { mergedSessions, type MergedSessions } from "./merged-sessions.js";
import { reviewHandoff } from "./review-handoff.js";
import { mergeStageSplitIn, type MergeStageSplit } from "./merge-stage.js";
import { reReviewRates } from "./re-review-rates.js";
import { nameBottleneck, type Bottleneck } from "./bottleneck.js";
import { sourceFigures, type TerminalFigures } from "./source-figures.js";
import {
  inWindow,
  scopeOf,
  windowOf,
  type Scope,
  type Span,
  type ScopeOptions,
} from "./scope.js";

export const REPORT_VERSION = 44;

export type { StageTotals, Toil } from "./tally.js";
export type { Scope, ScopeOptions } from "./scope.js";
export type { Bottleneck };

export interface FlowReport
  extends FrictionMetrics, MergedChangeFigures, QuestionFigures {
  version: typeof REPORT_VERSION;
  asOf: string;
  scope: Scope;
  ideas: { total: number; completed: number };
  minCompletedIdeas: number;
  stages: StageTotals[];
  leadTime: LeadTime;
  metrics: CostMetrics;
  bottleneck: Bottleneck | null;
  bottleneckNote: string | null;
  unmappedEvents: number;
  attribution: Attribution;
  guardBlocks: GuardBlocks[];
  guardBlocksByRule: GuardBlocksByRule;
  outcomes: Outcomes;
  hostPressure: HostPressure;
  reviewMisses: ReviewMisses;
  reviewHandoff: ReturnType<typeof reviewHandoff>;
  reReviews: ReturnType<typeof reReviewRates>;
  tierShares: ReturnType<typeof tierShares>;
  unstampedSpawns: UnstampedSpawns;
  finishDetection: FinishDetection;
  stalledPanes: StalledPanes;
  terminal: TerminalFigures | null;
  mergedSessionsSplit?: MergedSessions;
  mergeStageSplit?: MergeStageSplit;
}

export interface ReportOptions extends ScopeOptions, ReportSettings {
  asOf: Date;
  minCompletedIdeas: number;
  hostDays?: number;
  windowEffort?: string;
  sessionsPerMerged?: boolean;
  mergeStage?: boolean;
}

type State = "active" | "waiting" | "closed";

const STATE_AFTER: Partial<Record<Kind, State>> = {
  "session.start": "active",
  "tool.start": "active",
  "tool.end": "active",
  "pane.spawned": "active",
  "pane.busy": "active",
  "pane.waiting": "waiting",
  "pane.closed": "closed",
  "session.stop": "closed",
};

function chargeActor(
  tally: Tally,
  items: { event: LedgerEvent; stage: Stage }[],
): Span[] {
  const spans: Span[] = [];
  let closed = false;
  let start = time((items[0] as (typeof items)[number]).event);
  let life = newLife((items[0] as (typeof items)[number]).event, tally.window);
  items.forEach(({ event, stage }, i) => {
    const at = time(event);
    if (
      closed &&
      (event.kind === "pane.spawned" || event.kind === "session.start")
    ) {
      closed = false;
      start = at;
      life = newLife(event, tally.window);
    }
    const state =
      event.kind === "pane.finished" && event.source === "terminal"
        ? "closed"
        : STATE_AFTER[event.kind];
    if (closed) {
      return;
    }
    chargeToil(
      (kind, ms) => tally.addToilMs(stage, kind, ms),
      event,
      at,
      start,
      life,
    );
    if (state === "closed") {
      closed = true;
      spans.push([start, at]);
    } else if (state !== undefined && i < items.length - 1) {
      const next = time((items[i + 1] as (typeof items)[number]).event);
      tally.add(stage, state === "active" ? "activeMs" : "waitingMs", at, next);
      tally.present(stage, at, next);
      if (state === "waiting") {
        life.waits.push([at, next]);
        tally.addToil(stage, "waiting", at, next);
      }
    }
  });
  if (!closed) {
    spans.push([start, time((items.at(-1) as (typeof items)[number]).event)]);
  }
  return spans;
}

function actorTime(
  tally: Tally,
  events: { event: LedgerEvent; stage: Stage }[],
): Span[] {
  const byActor = new Map<string, typeof events>();
  for (const item of events) {
    const key = item.event.pane ?? item.event.session;
    if (key !== undefined) {
      const list = byActor.get(key) ?? [];
      list.push(item);
      byActor.set(key, list);
    }
  }
  const lifetimes: Span[][] = [];
  for (const items of byActor.values()) {
    items.sort((x, y) => time(x.event) - time(y.event));
    const spans = chargeActor(tally, items);
    if ((items[0] as (typeof items)[number]).stage !== "orchestrate") {
      lifetimes.push(spans);
    }
  }
  return lifetimes.flat();
}

function chargeIdea(
  tally: Tally,
  own: LedgerEvent[],
  waits: GithubWait[],
  stageOf: ReturnType<typeof stageResolver>,
): number {
  tally.beginIdea();
  const mergedAt = firstTime(own, (e) => e.kind === "pr.merged");
  const mapped: { event: LedgerEvent; stage: Stage }[] = [];
  let unmapped = 0;
  for (const event of own) {
    if (COST_KINDS.has(event.kind)) {
      continue;
    }
    const stage = stageOf(event, mergedAt);
    const inRange = inWindow(tally.window, time(event));
    if (stage !== undefined) {
      if (inRange) {
        tally.count(stage);
        tally.present(stage, time(event), time(event));
      }
      mapped.push({ event, stage });
    } else if (inRange) {
      unmapped += 1;
    }
  }
  githubWaits(tally, waits, actorTime(tally, mapped));
  tally.endIdea();
  return unmapped;
}

function mergedSessionsSplitIn(
  events: LedgerEvent[],
  options: ReportOptions,
  tally: Tally,
): { mergedSessionsSplit?: MergedSessions } {
  const { splitAt } = options;
  if (options.sessionsPerMerged !== true || splitAt === undefined) {
    return {};
  }
  return {
    mergedSessionsSplit: mergedSessions(
      events,
      { ...options, splitAt },
      (span) => tally.activeSecondsIn(span),
    ),
  };
}

export function buildReport(
  events: LedgerEvent[],
  options: ReportOptions,
): FlowReport {
  const { asOf, minCompletedIdeas } = options;
  const stageOf = stageResolver(events);
  const scope = scopeOf(options);
  const window = windowOf(options);
  const { byIdea, unattributed, orphans, named, landed } = groupByIdea(
    events,
    window,
  );
  const covered = select(byIdea, scope, window, asOf.getTime());
  const tally = new Tally(window);
  const ownByIdea = new Map<string, LedgerEvent[]>();
  let unmapped = 0;
  let completed = 0;
  for (const [idea, { own, waits }] of covered) {
    ownByIdea.set(idea, own);
    unmapped += chargeIdea(tally, own, waits, stageOf);
    const outcome = firstClosed(own);
    completed += outcome !== undefined && inWindow(window, outcome) ? 1 : 0;
  }
  unmapped += scope.ideas === null ? unattributed : 0;
  return {
    version: REPORT_VERSION,
    asOf: asOf.toISOString(),
    scope,
    ideas: { total: covered.size, completed },
    minCompletedIdeas,
    stages: tally.stages(),
    ...ideaMetrics(ownByIdea, window, options.cost),
    ...frictionMetrics(named, ownByIdea, window, options.cost),
    ...nameBottleneck(tally, completed, minCompletedIdeas),
    unmappedEvents: unmapped,
    attribution: measureAttribution(
      [...covered.values()].map((c) => c.own),
      scope.ideas === null ? orphans : [],
      window,
      landed,
      {
        mergedAt: (own) => firstTime(own, (e) => e.kind === "pr.merged"),
        hasStage: (event, mergedAt) => stageOf(event, mergedAt) !== undefined,
        hasRole: roleResolver(events),
      },
    ),
    guardBlocks: guardBlocks(named, window),
    guardBlocksByRule: guardBlocksByRule(named, window),
    outcomes: outcomes(named, window),
    hostPressure: hostPressure(named, window, {
      trailingDays: options.hostDays ?? DEFAULT_HOST_DAYS,
      asOf,
    }),
    ...questionFigures(named, window, asOf),
    reviewMisses: reviewMisses(named, window, { asOf }),
    reviewHandoff: reviewHandoff(events, window),
    reReviews: reReviewRates(events, window),
    ...mergedChangeFigures(named, window, options),
    tierShares: tierShares(named, window),
    unstampedSpawns: unstampedSpawns(named, window),
    ...sourceFigures(events, named, ownByIdea, window, asOf.getTime()),
    ...mergedSessionsSplitIn(
      scope.ideas === null ? events : [...ownByIdea.values()].flat(),
      options,
      tally,
    ),
    ...mergeStageSplitIn(events, window, options),
  };
}
