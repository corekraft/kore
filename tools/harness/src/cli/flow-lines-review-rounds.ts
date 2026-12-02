import type { FlowReport, ReviewRounds } from "../flow/index.js";
import { changes } from "./flow-lines-writer-cost.js";

const TITLE = "Failed review rounds and review coverage";

const perChange = (rate: number | null) =>
  rate === null ? "per merged change not read" : `${rate} per merged change`;

function coverageText(
  reviewed: number,
  merged: number,
  coverage: number | null,
): string {
  const share =
    coverage === null ? "not read" : `${Math.round(coverage * 100)}%`;
  return `review coverage ${reviewed} of ${changes(merged)}, ${share}`;
}

export function reviewRoundLines({ tiers, unlinked }: ReviewRounds): string[] {
  const tierLines = Object.entries(tiers).map(
    ([tier, row]) =>
      `${TITLE}, writer tier ${tier}, ${changes(row.mergedChanges)}: failed review rounds ${row.failedReviewRounds} over ${changes(row.mergedChanges)}, ${perChange(row.failedReviewRoundsPerMergedChange)}; rework ${row.rework} over ${changes(row.mergedChanges)}, ${perChange(row.reworkPerMergedChange)}; ${coverageText(row.reviewedChanges, row.mergedChanges, row.reviewCoverage)}`,
  );
  const unlinkedLine = `${TITLE}, unlinked row (${changes(unlinked.mergedChanges)} with no writer tier): failed review rounds ${unlinked.failedReviewRounds}; rework not read, no writer tier; ${coverageText(unlinked.reviewedChanges, unlinked.mergedChanges, unlinked.reviewCoverage)}`;
  return [...tierLines, unlinkedLine];
}

export function reviewRoundReportLines({
  reviewRounds,
  reviewRoundsSplit,
}: Pick<FlowReport, "reviewRounds" | "reviewRoundsSplit">): string[] {
  if (reviewRoundsSplit === undefined) {
    return reviewRoundLines(reviewRounds);
  }
  const { at, before, after } = reviewRoundsSplit;
  const indented = (rounds: ReviewRounds) =>
    reviewRoundLines(rounds).map((line) => `  ${line}`);
  return [
    ...reviewRoundLines(reviewRounds),
    `Failed review rounds and review coverage by writer tier, before ${at}:`,
    ...indented(before),
    `Failed review rounds and review coverage by writer tier, on or after ${at}:`,
    ...indented(after),
  ];
}
