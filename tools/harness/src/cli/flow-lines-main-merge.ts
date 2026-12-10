import type { MainMergeFigure, MainMergeSplit } from "../flow/index.js";

const side = ({
  reReviews,
  afterMainMerge,
  mergeStageWaitSeconds,
}: MainMergeFigure): string =>
  `${afterMainMerge} of ${reReviews} re-reviews, merge-stage wait ${mergeStageWaitSeconds}s`;

export function mainMergeLines({
  at,
  before,
  after,
}: MainMergeSplit): string[] {
  return [
    `Re-reviews that follow a merge of main alone, split at ${at}: before ${side(before)}; after ${side(after)}`,
  ];
}
