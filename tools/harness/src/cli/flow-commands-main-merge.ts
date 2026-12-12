import {
  buildReport,
  mainMergeReReviews,
  reReviewStarts,
  windowOf,
  type MainMergeSplit,
  type Span,
} from "../flow/index.js";
import { FlagError } from "../flag/index.js";
import type { LedgerEvent } from "../ledger/index.js";
import {
  JudgeError,
  mainMergeCheck,
  VERDICT_CARRY_FLAG,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { DEFAULT_REPO } from "./poll-helpers.js";
import { localFlagOn } from "./pr-open-review.js";

type ReportOptions = Parameters<typeof buildReport>[1];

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

async function verdictCarryOn(context: CommandContext): Promise<boolean> {
  try {
    return await localFlagOn(context, VERDICT_CARRY_FLAG);
  } catch (error) {
    if (error instanceof FlagError) {
      context.deps.stderr(
        `verdict-carry was not read, so no re-review figures are printed: ${error.message}. Fix the value in infra/environments/local/environment.yaml.\n`,
      );
      return false;
    }
    throw error;
  }
}

export async function mainMergeReport(
  context: CommandContext,
  events: LedgerEvent[],
  options: ReportOptions,
): Promise<{ mainMerge?: MainMergeSplit }> {
  const splitAt = options.splitAt;
  if (splitAt === undefined || !(await verdictCarryOn(context))) {
    return {};
  }
  const { ideas: _ideas, ...all } = options;
  const window = windowOf(all);
  let check;
  try {
    check = await mainMergeCheck(
      context.deps.runner,
      await context.deps.root(),
      DEFAULT_REPO,
    );
  } catch (error) {
    if (error instanceof JudgeError) {
      context.deps.stderr(
        `The re-review figures are not printed. ${error.message}\n`,
      );
      return {};
    }
    throw error;
  }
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
