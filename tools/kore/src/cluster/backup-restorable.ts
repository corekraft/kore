import { featureEnabled, type Environment } from "../config/index.js";
import type { DrillEvidence } from "./backup-evidence.js";
import {
  databaseBackupsFlag,
  type FreshnessRecord,
  type RestorableVerdict,
} from "./backup-records.js";

const HOUR_MS = 60 * 60 * 1000;

const FRESHNESS_WINDOW_MS = 24 * HOUR_MS;

const DRILL_WINDOW_MS = 30 * 24 * HOUR_MS;

export interface AttestedManifest {
  digest: string;
  sizeBytes: number;
}

export interface RestorableInputs {
  environment: Pick<Environment, "name" | "features">;
  now: Date;
  freshness: FreshnessRecord | undefined;
  manifest: AttestedManifest | undefined;
  evidence: DrillEvidence;
}

function ageMs(now: Date, time: string): number {
  return now.getTime() - Date.parse(time);
}

function within(age: number, window: number): boolean {
  return age >= 0 && age < window;
}

export async function restorableBackup(
  database: string,
  inputs: RestorableInputs,
): Promise<RestorableVerdict> {
  const refuse = (reason: string): RestorableVerdict => ({
    restorable: false,
    database,
    reason,
  });
  const { environment, now, freshness, manifest } = inputs;
  if (!featureEnabled(environment, databaseBackupsFlag)) {
    return refuse(
      `${databaseBackupsFlag} is off in ${environment.name}, so no backup of ${database} is restorable there; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
    );
  }
  if (freshness === undefined || freshness.database !== database) {
    return refuse(
      `there is no freshness record for ${database}, so the backup job has not recorded a backup; the job runs as kore-backup-daily in kore-backup, so check that it has run and completed`,
    );
  }
  if (manifest === undefined) {
    return refuse(
      `no manifest was given for ${database}, so its digest and size cannot be compared with the freshness record; read the manifest the backup job wrote beside its object and check again`,
    );
  }
  if (
    manifest.digest.toLowerCase() !== freshness.manifestDigest.toLowerCase() ||
    manifest.sizeBytes !== freshness.sizeBytes
  ) {
    return refuse(
      `the manifest digest or size of ${database} differs from the digest and size the backup job recorded; do not restore that backup, and wait for the next run of kore-backup-daily to record a new one`,
    );
  }
  if (!within(ageMs(now, freshness.time), FRESHNESS_WINDOW_MS)) {
    return refuse(
      `the newest backup of ${database} is not under 24 hours old; wait for the next run of kore-backup-daily (the on-demand kore data backup is not built yet, #1649)`,
    );
  }
  const drills = await inputs.evidence.read();
  const passed = drills.some(
    (drill) =>
      drill.result === "passed" &&
      within(ageMs(now, drill.time), DRILL_WINDOW_MS),
  );
  if (!passed) {
    return refuse(
      `no passing restore drill in the drill evidence is younger than 30 days, so the backup of ${database} is not restorable; a restore drill that records a pass clears this, and that recorder is not built yet (#1671, #1663)`,
    );
  }
  return { restorable: true, database };
}
