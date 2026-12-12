import { featureEnabled, type Environment } from "../config/index.js";
import type {
  DrillEvidenceReader,
  DrillEvidenceRecord,
} from "./backup-evidence.js";
import {
  freshnessConfigMap,
  freshnessNamespace,
  type FreshnessRecord,
  type RestorableVerdict,
} from "./backup-records.js";

const HOUR_MS = 60 * 60 * 1000;

const FRESHNESS_WINDOW_MS = 24 * HOUR_MS;

const DRILL_WINDOW_MS = 30 * 24 * HOUR_MS;

const SHA256_HEX = /^[0-9a-f]{64}$/;

export interface RestorableInputs {
  environment: Pick<Environment, "name" | "features">;
  now: Date;
  freshness: FreshnessRecord | undefined;
  evidence: DrillEvidenceReader;
}

function ageMs(now: Date, time: string): number {
  return now.getTime() - Date.parse(time);
}

function within(age: number, window: number): boolean {
  return age >= 0 && age < window;
}

function isWriteChecksum(digest: string | undefined): digest is string {
  return digest !== undefined && SHA256_HEX.test(digest);
}

function uploadNotRecorded(database: string): string {
  return `the job did not record the upload of ${database}: its freshness record lacks the upload digest or size, so its manifest cannot be checked against the object it sent; the job records both when it PUTs the object (#1644, #1647), so run kore-backup-daily again once it does`;
}

function writeChecksumProblem(
  database: string,
  digest: string | undefined,
): string {
  const shown = digest === undefined ? "missing" : `"${digest}"`;
  return `the signed upload digest of ${database} is ${shown}, which is not the SHA-256 of the bytes the job sent (x-amz-content-sha256 must be 64 lowercase hex characters, and UNSIGNED-PAYLOAD or a streaming token signs no digest of the body); clear it by having the job sign the SHA-256 of the exact bytes it PUTs, spooling the ciphertext before the PUT or using a full-object checksum the target verifies, then run kore-backup-daily again (#1644)`;
}

function newestPassing(
  drills: readonly DrillEvidenceRecord[],
): DrillEvidenceRecord | undefined {
  return drills
    .filter((drill) => drill.result === "passed")
    .reduce<DrillEvidenceRecord | undefined>(
      (newest, drill) =>
        newest === undefined || Date.parse(drill.time) > Date.parse(newest.time)
          ? drill
          : newest,
      undefined,
    );
}

function drillReason(
  database: string,
  newest: DrillEvidenceRecord | undefined,
): string {
  const found =
    newest === undefined
      ? "no passing restore drill of any database"
      : `the newest passing restore drill is a ${newest.source} drill of ${newest.database} at ${newest.time}, which is not under 30 days old or is dated after now`;
  return `${found}, so the backup of ${database} is not restorable; a passing drill of any database under 30 days old clears this, and the recorder that writes one is not built yet (#1671, #1663)`;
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
  const { environment, now, freshness } = inputs;
  if (!featureEnabled(environment, "database-backups")) {
    return refuse(
      `database-backups is off in ${environment.name}, so no backup of ${database} is restorable there; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)`,
    );
  }
  if (freshness === undefined || freshness.database !== database) {
    return refuse(
      `there is no freshness record for ${database} in the ConfigMap ${freshnessConfigMap} in the namespace ${freshnessNamespace}, so the backup job has not recorded a backup; the job runs as kore-backup-daily in kore-backup, so check that it has run and completed`,
    );
  }
  if (
    freshness.uploadDigest === undefined &&
    freshness.uploadSizeBytes === undefined
  ) {
    return refuse(uploadNotRecorded(database));
  }
  if (!isWriteChecksum(freshness.uploadDigest)) {
    return refuse(writeChecksumProblem(database, freshness.uploadDigest));
  }
  if (freshness.uploadSizeBytes === undefined) {
    return refuse(uploadNotRecorded(database));
  }
  if (
    freshness.manifestDigest !== freshness.uploadDigest ||
    freshness.sizeBytes !== freshness.uploadSizeBytes
  ) {
    return refuse(
      `the manifest digest or size of ${database} differs from the upload the job recorded; do not restore that backup, and wait for the next run of kore-backup-daily to record a new one`,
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
    return refuse(drillReason(database, newestPassing(drills)));
  }
  return { restorable: true, database };
}
