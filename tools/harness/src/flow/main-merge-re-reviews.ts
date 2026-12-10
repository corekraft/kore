import type { LedgerEvent } from "../ledger/index.js";
import { splitSpanAt, type SplitFigures } from "./date-split.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

const STARTED = /^started:([0-9a-f]{7,40})(?::delta:[0-9a-f]{7,40})?$/;
const VERDICT = /^(?:posted|unchanged):([0-9a-f]{7,40})$/;

export interface ReReviewStart {
  number: number;
  earlier: string;
  head: string;
  at: number;
}

export interface FlaggedReReview extends ReReviewStart {
  aloneMerge: boolean;
}

export interface MainMergeFigure {
  reReviews: number;
  afterMainMerge: number;
  mergeStageWaitSeconds: number;
}

export type MainMergeSplit = SplitFigures<MainMergeFigure>;

export function reReviewStarts(
  events: LedgerEvent[],
  window: Span,
): ReReviewStart[] {
  const reviews = events.filter((e) => e.kind === "review.run");
  return reviews.flatMap((start): ReReviewStart[] => {
    const head = STARTED.exec(start.label ?? "")?.[1];
    if (
      head === undefined ||
      start.number === undefined ||
      !inWindow(window, time(start))
    ) {
      return [];
    }
    const earlier = reviews
      .flatMap((verdict) => {
        const verdictHead = VERDICT.exec(verdict.label ?? "")?.[1];
        return verdict.number === start.number &&
          verdictHead !== undefined &&
          verdictHead !== head &&
          time(verdict) <= time(start)
          ? [{ head: verdictHead, at: time(verdict) }]
          : [];
      })
      .sort((a, b) => a.at - b.at)
      .at(-1);
    return earlier === undefined
      ? []
      : [
          {
            number: start.number,
            earlier: earlier.head,
            head,
            at: time(start),
          },
        ];
  });
}

function figureIn(
  starts: FlaggedReReview[],
  side: Span,
  mergeWaitIn: (span: Span) => number,
): MainMergeFigure {
  const inside = starts.filter((start) => inWindow(side, start.at));
  return {
    reReviews: inside.length,
    afterMainMerge: inside.filter((start) => start.aloneMerge).length,
    mergeStageWaitSeconds: mergeWaitIn(side),
  };
}

export function mainMergeReReviews(
  starts: FlaggedReReview[],
  window: Span,
  splitAt: Date,
  mergeWaitIn: (span: Span) => number,
): MainMergeSplit {
  const { before, after } = splitSpanAt(window, splitAt);
  return {
    at: splitAt.toISOString(),
    before: figureIn(starts, before, mergeWaitIn),
    after: figureIn(starts, after, mergeWaitIn),
  };
}
