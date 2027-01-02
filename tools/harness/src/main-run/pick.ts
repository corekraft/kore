export interface WaitingMerge {
  readonly sha: string;
  readonly mergedAt: Date;
}

const GROUP_RUN_MERGE_COUNT = 20;
const GROUP_RUN_MAX_WAIT_MS = 10 * 60 * 1000;

export function pickGroupRunCommit(
  waitingOldestFirst: readonly WaitingMerge[],
  now: Date,
): string | undefined {
  const newest = waitingOldestFirst.at(-1);
  const oldest = waitingOldestFirst.at(0);
  if (newest === undefined || oldest === undefined) {
    return undefined;
  }
  const waitedMs = now.getTime() - oldest.mergedAt.getTime();
  const runIsDue =
    waitingOldestFirst.length >= GROUP_RUN_MERGE_COUNT ||
    waitedMs >= GROUP_RUN_MAX_WAIT_MS;
  return runIsDue ? newest.sha : undefined;
}
