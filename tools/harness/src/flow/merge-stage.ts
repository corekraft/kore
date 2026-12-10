import type { LedgerEvent } from "../ledger/index.js";
import {
  earliest,
  figureOf,
  STARTED,
  VERDICT,
  type IntervalFigure,
} from "./review-handoff.js";
import { inWindow, type Span } from "./scope.js";

export interface MergeStageSplit {
  queueWait: IntervalFigure;
  timeToReviewStart: IntervalFigure;
  reviewTime: IntervalFigure;
}

function eventsByPull(events: LedgerEvent[]): LedgerEvent[][] {
  const groups = new Map<number, LedgerEvent[]>();
  for (const event of events) {
    if (event.number !== undefined) {
      groups.set(event.number, [...(groups.get(event.number) ?? []), event]);
    }
  }
  return [...groups.values()];
}

export function mergeStageSplit(
  events: LedgerEvent[],
  window: Span,
): MergeStageSplit {
  const queueWait: number[] = [];
  const timeToReviewStart: number[] = [];
  const reviewTime: number[] = [];
  for (const own of eventsByPull(events)) {
    const merged = earliest(own, (e) => e.kind === "pr.merged", -Infinity);
    if (merged === undefined || !inWindow(window, merged)) {
      continue;
    }
    const opened = earliest(own, (e) => e.kind === "pr.opened", -Infinity);
    if (opened === undefined || opened > merged) {
      continue;
    }
    const beforeMerge = (t: number | undefined) =>
      t !== undefined && t <= merged ? t : undefined;
    const started = beforeMerge(
      earliest(
        own,
        (e) => e.kind === "review.run" && STARTED.test(e.label ?? ""),
        opened,
      ),
    );
    const verdict =
      started === undefined
        ? undefined
        : beforeMerge(
            earliest(
              own,
              (e) => e.kind === "review.run" && VERDICT.test(e.label ?? ""),
              started,
            ),
          );
    if (started !== undefined) {
      timeToReviewStart.push((started - opened) / 1000);
    }
    if (started !== undefined && verdict !== undefined) {
      reviewTime.push((verdict - started) / 1000);
    }
    queueWait.push((merged - (verdict ?? started ?? opened)) / 1000);
  }
  return {
    queueWait: figureOf(queueWait),
    timeToReviewStart: figureOf(timeToReviewStart),
    reviewTime: figureOf(reviewTime),
  };
}

export function mergeStageSplitIn(
  events: LedgerEvent[],
  window: Span,
  options: { mergeStage?: boolean },
): { mergeStageSplit?: MergeStageSplit } {
  return options.mergeStage === true
    ? { mergeStageSplit: mergeStageSplit(events, window) }
    : {};
}
