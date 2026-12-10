import type { MergeStageSplit } from "../flow/index.js";

type Figure = MergeStageSplit["queueWait"];

function line(label: string, { count, p50Seconds, p60Seconds }: Figure) {
  const title = `Merge stage, ${label}`;
  return p50Seconds === null || p60Seconds === null
    ? `${title}: no merged change with this part recorded in this range`
    : `${title}: ${count} merged changes, p50 ${Math.round(p50Seconds)}s, p60 ${Math.round(p60Seconds)}s`;
}

export function mergeStageLines({
  mergeStageSplit,
}: {
  mergeStageSplit?: MergeStageSplit;
}): string[] {
  if (mergeStageSplit === undefined) {
    return [];
  }
  return [
    line("queue wait", mergeStageSplit.queueWait),
    line("time to review start", mergeStageSplit.timeToReviewStart),
    line("review time", mergeStageSplit.reviewTime),
  ];
}
