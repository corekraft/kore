import { featureEnabled, type Environment } from "../config/index.js";
import {
  checkNewestCanary,
  DrillCheckError,
  lossWindow,
  type CanaryCheckDeps,
  type WeeklyDrillJob,
} from "./backup-drill-check.js";
import {
  recordRestoreDrill,
  type DrillRecordOutcome,
} from "./backup-drill-record.js";
import type { DrillEvidence } from "./backup-evidence.js";
import { databaseBackupsFlag } from "./backup-records.js";

export interface WeeklyRestoreDrillInputs {
  job: WeeklyDrillJob;
  canary: CanaryCheckDeps;
  refuseOutsidePrefix: () => Promise<void>;
  environment: Pick<Environment, "name" | "features">;
  evidence: DrillEvidence;
  now: Date;
}

export type WeeklyRestoreDrillVerdict = (
  { verdict: "passed"; object: string } | { verdict: "failed"; reason: string }
) & { outcome: DrillRecordOutcome; lossWindow: string };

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

async function judgeDrill(
  job: WeeklyDrillJob,
  canary: CanaryCheckDeps,
  refuseOutsidePrefix: () => Promise<void>,
): Promise<CanaryJudgement> {
  try {
    await refuseOutsidePrefix();
  } catch (error) {
    if (error instanceof DrillCheckError) {
      return { verdict: "failed", reason: error.message };
    }
    throw error;
  }
  return await judgeNewestCanary(job, canary);
}

export async function runWeeklyRestoreDrill(
  inputs: WeeklyRestoreDrillInputs,
): Promise<WeeklyRestoreDrillVerdict> {
  const { job, canary, refuseOutsidePrefix, environment, evidence, now } =
    inputs;
  const reportsLossWindow = featureEnabled(environment, databaseBackupsFlag);
  if (!reportsLossWindow) {
    throw new Error(
      `database-backups is off in ${environment.name}, so the weekly canary drill ran nothing and read no canary; the flag turns on only through harness flag activate, after its live-run outcome is recorded`,
    );
  }
  const judgement = await judgeDrill(job, canary, refuseOutsidePrefix);
  const outcome = await recordRestoreDrill(
    {
      database: job.database,
      source: "weekly-canary",
      result: judgement.verdict,
    },
    { environment, now, evidence },
  );
  return { ...judgement, lossWindow, outcome };
}
