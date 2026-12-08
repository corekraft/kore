import { featureEnabled, type Environment } from "../config/index.js";
import type {
  DrillEvidence,
  DrillEvidenceRecord,
  DrillResult,
  DrillSource,
} from "./backup-evidence.js";

export interface RestoreDrill {
  database: string;
  source: string;
  result: string;
}

export interface RestoreDrillInputs {
  environment: Pick<Environment, "name" | "features">;
  now: Date;
  evidence: DrillEvidence;
}

export type DrillRecordOutcome =
  | { recorded: true; record: DrillEvidenceRecord }
  | { recorded: false; reason: string };

function isDrillSource(value: string): value is DrillSource {
  return value === "controller" || value === "weekly-canary";
}

function isDrillResult(value: string): value is DrillResult {
  return value === "passed" || value === "failed";
}

export async function recordRestoreDrill(
  drill: RestoreDrill,
  inputs: RestoreDrillInputs,
): Promise<DrillRecordOutcome> {
  const { environment, now, evidence } = inputs;
  const refuse = (reason: string): DrillRecordOutcome => ({
    recorded: false,
    reason,
  });
  if (!featureEnabled(environment, "database-backups")) {
    return refuse(
      `database-backups is off in ${environment.name}, so no drill of ${drill.database} is recorded there; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
    );
  }
  if (!isDrillSource(drill.source)) {
    return refuse(
      `the drill source "${drill.source}" is not a drill source: a restore drill records as controller or weekly-canary, so name one of those`,
    );
  }
  if (!isDrillResult(drill.result)) {
    return refuse(
      `the drill result "${drill.result}" is not a result: a restore drill records as passed or failed`,
    );
  }
  const record: DrillEvidenceRecord = {
    source: drill.source,
    time: now.toISOString(),
    database: drill.database,
    result: drill.result,
  };
  await evidence.append(record);
  return { recorded: true, record };
}
