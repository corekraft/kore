import type { FlowReport } from "../flow/index.js";
import { breakEvenReportLines } from "./flow-lines-break-even.js";
import { reviewRoundReportLines } from "./flow-lines-review-rounds.js";
import { sendBackTierReportLines } from "./flow-lines-send-back-split.js";
import { violationReportLines } from "./flow-lines-violations.js";

export type TierReport = Pick<
  FlowReport,
  | "sendBackTiers"
  | "sendBackTiersSplit"
  | "reviewRounds"
  | "reviewRoundsSplit"
  | "violationsByRule"
  | "violationsByRuleSplit"
  | "breakEven"
  | "breakEvenSplit"
>;

export function writerTierReportLines(report: TierReport): string[] {
  return [
    ...sendBackTierReportLines(report),
    ...reviewRoundReportLines(report),
    ...violationReportLines(report),
    ...breakEvenReportLines(report),
  ];
}
