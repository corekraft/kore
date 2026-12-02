import type { FlowReport } from "../flow/index.js";

export const seconds = (value: number) => `${Math.round(value)}s`;

function leadLine(
  label: string,
  { ideas, medianSeconds, maxSeconds }: FlowReport["leadTime"],
): string {
  return medianSeconds === null || maxSeconds === null
    ? `${label}: no completed ideas`
    : `${label}: ${ideas.length} ideas, median ${seconds(medianSeconds)}, max ${seconds(maxSeconds)}`;
}

export function leadLines({
  leadTime,
  terminal,
}: Pick<FlowReport, "leadTime" | "terminal">): string[] {
  if (terminal === null) {
    return [leadLine("Lead time", leadTime)];
  }
  return [
    leadLine("Lead time (herdr)", leadTime),
    leadLine("Lead time (terminal)", terminal.leadTime),
  ];
}
