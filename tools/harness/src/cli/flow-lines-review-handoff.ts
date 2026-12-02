import type { FlowReport } from "../flow/index.js";

type Interval = FlowReport["reviewHandoff"]["openToStart"];

function line(label: string, { count, p50Seconds, p60Seconds }: Interval) {
  const title = `Review hand-off, ${label}`;
  return p50Seconds === null || p60Seconds === null
    ? `${title}: no recorded review starts in this range`
    : `${title}: ${count} pull requests, p50 ${Math.round(p50Seconds)}s, p60 ${Math.round(p60Seconds)}s`;
}

export function reviewHandoffLines({
  openToStart,
  startToVerdict,
}: FlowReport["reviewHandoff"]): string[] {
  return [
    line("open to review start", openToStart),
    line("review start to verdict", startToVerdict),
  ];
}
