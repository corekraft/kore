import { featureEnabled } from "../config/index.js";
import type { CanaryCheckDeps, WeeklyDrillJob } from "./backup-drill-check.js";
import {
  runWeeklyRestoreDrill,
  type WeeklyRestoreDrillVerdict,
} from "./backup-drill.js";
import type { DrillEvidence } from "./backup-evidence.js";
import { databaseBackupsFlag } from "./backup-records.js";

export type { WeeklyRestoreDrillVerdict };

export interface WeeklyDrillDeps {
  features: Record<string, boolean>;
  canary: CanaryCheckDeps;
  evidence: DrillEvidence;
}

export function weeklyDrillOn(
  drill: WeeklyDrillDeps | undefined,
): drill is WeeklyDrillDeps {
  return (
    drill !== undefined &&
    featureEnabled({ features: drill.features }, databaseBackupsFlag)
  );
}

export async function runWeeklyDrill(
  drill: WeeklyDrillDeps,
  job: WeeklyDrillJob,
  now: Date,
): Promise<WeeklyRestoreDrillVerdict> {
  return await runWeeklyRestoreDrill({
    job,
    canary: drill.canary,
    environment: { name: job.environment, features: drill.features },
    evidence: drill.evidence,
    now,
  });
}
