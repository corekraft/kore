import { readPlanFromReport, type SessionReport } from "./judgment-report.js";
import type { PlanRead } from "./judgment-plan.js";

export interface AnswerReads {
  reportOf: (name: string) => Promise<SessionReport | undefined>;
}

export const NO_SUMMARY = "The reader wrote no report, so it left no summary.";

export async function readPlanOf(
  reads: AnswerReads,
  name: string,
): Promise<PlanRead> {
  return readPlanFromReport((await reads.reportOf(name))?.plan);
}

export async function readSummaryOf(
  reads: AnswerReads,
  name: string,
): Promise<string> {
  return (await reads.reportOf(name))?.summary ?? NO_SUMMARY;
}
