// The review hand-off lines of the human flow report (#2993): open to review start, and review start to
// verdict, each with its count and its p50 and p60 in seconds.
import type { FlowReport } from "../flow/index.js";

type Interval = FlowReport["reviewHandoff"]["openToStart"];

function line(label: string, { count, p50Seconds, p60Seconds }: Interval) {
  const title = `Review hand-off, ${label}`;
  return p50Seconds === null || p60Seconds === null
    ? `${title}: no recorded review starts in this range`
    : `${title}: ${count} pull requests, p50 ${Math.round(p50Seconds)}s, p60 ${Math.round(p60Seconds)}s`;
}

/** The two hand-off lines: open to review start, then review start to verdict. */
export function reviewHandoffLines({
  openToStart,
  startToVerdict,
}: FlowReport["reviewHandoff"]): string[] {
  return [
    line("open to review start", openToStart),
    line("review start to verdict", startToVerdict),
  ];
}
