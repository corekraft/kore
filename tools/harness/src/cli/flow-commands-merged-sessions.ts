import {
  buildReport,
  mainMergeReReviews,
  mergedSessions,
  reReviewStarts,
  windowOf,
  type MainMergeSplit,
  type MergedSessions,
  type Span,
} from "../flow/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import {
  LIGHT_PATH_FLAG,
  mainMergeCheck,
  VERDICT_CARRY_FLAG,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn } from "./flow-local-flag.js";
import { DEFAULT_REPO } from "./poll-helpers.js";

type ReportOptions = Parameters<typeof buildReport>[1];

export function lightPathOn(context: CommandContext): Promise<boolean> {
  return localFlagOn(context, LIGHT_PATH_FLAG);
}

function activeSecondsIn(events: LedgerEvent[], options: ReportOptions) {
  return ([since, until]: Span): number => {
    const bounds = {
      ...(Number.isFinite(since) ? { since: new Date(since) } : {}),
      ...(Number.isFinite(until) ? { until: new Date(until) } : {}),
    };
    return buildReport(events, { ...options, ...bounds }).stages.reduce(
      (total, stage) => total + stage.activeSeconds,
      0,
    );
  };
}

export async function mergedSessionsReport(
  context: CommandContext,
  events: LedgerEvent[],
  options: ReportOptions,
): Promise<{ mergedSessions?: MergedSessions }> {
  const splitAt = options.splitAt;
  if (splitAt === undefined || !(await lightPathOn(context))) {
    return {};
  }
  const { ideas: _ideas, ...all } = options;
  return {
    mergedSessions: mergedSessions(
      events,
      { ...all, splitAt },
      activeSecondsIn(events, all),
    ),
  };
}

function mergeWaitIn(
  events: LedgerEvent[],
  options: ReportOptions,
): (span: Span) => number {
  return ([since, until]) => {
    const bounds = {
      ...(Number.isFinite(since) ? { since: new Date(since) } : {}),
      ...(Number.isFinite(until) ? { until: new Date(until) } : {}),
    };
    const stages = buildReport(events, { ...options, ...bounds }).stages;
    return stages.find((stage) => stage.stage === "merge")?.waitingSeconds ?? 0;
  };
}

export async function mainMergeReport(
  context: CommandContext,
  events: LedgerEvent[],
  options: ReportOptions,
): Promise<{ mainMerge?: MainMergeSplit }> {
  const splitAt = options.splitAt;
  if (
    splitAt === undefined ||
    !(await localFlagOn(context, VERDICT_CARRY_FLAG))
  ) {
    return {};
  }
  const { ideas: _ideas, ...all } = options;
  const window = windowOf(all);
  const check = await mainMergeCheck(
    context.deps.runner,
    await context.deps.root(),
    DEFAULT_REPO,
  );
  const starts = await Promise.all(
    reReviewStarts(events, window).map(async (start) => ({
      ...start,
      aloneMerge: await check(start.earlier, start.head),
    })),
  );
  return {
    mainMerge: mainMergeReReviews(
      starts,
      window,
      splitAt,
      mergeWaitIn(events, all),
    ),
  };
}
