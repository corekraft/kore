import type { MergedSessions } from "../flow/index.js";
import { mergedSessionLines } from "./flow-lines-merged-sessions.js";

export function mergedSessionReportLines({
  mergedSessionsSplit,
}: {
  mergedSessionsSplit?: MergedSessions;
}): string[] {
  return mergedSessionsSplit === undefined
    ? []
    : mergedSessionLines(mergedSessionsSplit);
}
