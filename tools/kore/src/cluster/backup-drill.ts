import type { Environment } from "../config/index.js";
import {
  checkNewestCanary,
  DrillCheckError,
  type CanaryCheckDeps,
  type WeeklyDrillJob,
} from "./backup-drill-check.js";
import {
  recordRestoreDrill,
  type DrillRecordOutcome,
} from "./backup-drill-record.js";
import type { DrillEvidence } from "./backup-evidence.js";

export interface WeeklyRestoreDrillInputs {
  job: WeeklyDrillJob;
  canary: CanaryCheckDeps;
  environment: Pick<Environment, "name" | "features">;
  evidence: DrillEvidence;
  now: Date;
}

export type WeeklyRestoreDrillVerdict = (
  { verdict: "passed"; object: string } | { verdict: "failed"; reason: string }
) & { outcome: DrillRecordOutcome };

type CanaryJudgement =
  { verdict: "passed"; object: string } | { verdict: "failed"; reason: string };

async function judgeNewestCanary(
  job: WeeklyDrillJob,
  canary: CanaryCheckDeps,
): Promise<CanaryJudgement> {
  try {
    return { verdict: "passed", object: await checkNewestCanary(job, canary) };
  } catch (error) {
    if (error instanceof DrillCheckError) {
      return { verdict: "failed", reason: error.message };
    }
    throw error;
  }
}

export async function runWeeklyRestoreDrill(
  inputs: WeeklyRestoreDrillInputs,
): Promise<WeeklyRestoreDrillVerdict> {
  const { job, canary, environment, evidence, now } = inputs;
  const judgement = await judgeNewestCanary(job, canary);
  const outcome = await recordRestoreDrill(
    {
      database: job.database,
      source: "weekly-canary",
      result: judgement.verdict,
    },
    { environment, now, evidence },
  );
  return { ...judgement, outcome };
}
