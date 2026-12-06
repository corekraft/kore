import type { DrillEvidence } from "./backup-evidence.js";
import type { FreshnessRecord, RestorableVerdict } from "./backup-records.js";

const HOUR_MS = 60 * 60 * 1000;

const FRESHNESS_WINDOW_MS = 24 * HOUR_MS;

const DRILL_WINDOW_MS = 30 * 24 * HOUR_MS;

export interface AttestedManifest {
  digest: string;
  sizeBytes: number;
}

export interface RestorableInputs {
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
  const { now, freshness, manifest } = inputs;
  if (freshness === undefined || freshness.database !== database) {
    return refuse(
      `there is no freshness record for ${database}, so the backup job has not recorded a backup`,
    );
  }
  if (
    manifest === undefined ||
    manifest.digest.toLowerCase() !== freshness.manifestDigest.toLowerCase() ||
    manifest.sizeBytes !== freshness.sizeBytes
  ) {
    return refuse(
      `the manifest digest or size of ${database} differs from the digest and size the backup job recorded`,
    );
  }
  if (!within(ageMs(now, freshness.time), FRESHNESS_WINDOW_MS)) {
    return refuse(`the newest backup of ${database} is not under 24 hours old`);
  }
  const drills = await inputs.evidence.read();
  const passed = drills.some(
    (drill) =>
      drill.result === "passed" &&
      within(ageMs(now, drill.time), DRILL_WINDOW_MS),
  );
  if (!passed) {
    return refuse(
      `no passing restore drill in the drill evidence is younger than 30 days, so the backup of ${database} is not restorable`,
    );
  }
  return { restorable: true, database };
}
