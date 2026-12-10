import type { MergedSessions } from "../flow/index.js";
import { changes } from "./flow-lines-writer-cost.js";

const perMergedSide = (
  perMerged: number | null,
  total: number,
  word: string,
  merged: number,
): string =>
  perMerged === null
    ? "no merged change"
    : `${perMerged} (${total} ${word}${total === 1 ? "" : "s"} over ${changes(merged)})`;

export function mergedSessionReportLines({
  mergedSessionsSplit,
}: {
  mergedSessionsSplit?: MergedSessions;
}): string[] {
  return mergedSessionsSplit === undefined
    ? []
    : mergedSessionLines(mergedSessionsSplit);
}

export function mergedSessionLines({
  at,
  before,
  after,
}: MergedSessions): string[] {
  return [
    `Sessions per merged change, split at ${at}: before ${perMergedSide(before.sessionsPerMerged, before.sessions, "session", before.merged)}, after ${perMergedSide(after.sessionsPerMerged, after.sessions, "session", after.merged)}`,
    `Agent-minutes per merged change, split at ${at}: before ${perMergedSide(before.agentMinutesPerMerged, before.agentMinutes, "minute", before.merged)}, after ${perMergedSide(after.agentMinutesPerMerged, after.agentMinutes, "minute", after.merged)}`,
  ];
}
