import { featureEnabled, type Environment } from "../config/index.js";
import { sha256 } from "./export-manifest.js";
import type { BackupManifest } from "./backup-manifest.js";
import type {
  DrillEvidenceRecord,
  DrillEvidenceReader,
} from "./backup-evidence.js";
import {
  databaseBackupsFlag,
  weeklyDrillWindowMs,
  type DrillStatus,
  type FreshnessRecord,
} from "./backup-records.js";

export interface DrillStatusSource {
  environment: Pick<Environment, "features">;
  evidence: DrillEvidenceReader;
}

export async function drillEvidenceOf(
  drills: DrillStatusSource | undefined,
): Promise<readonly DrillEvidenceRecord[] | undefined> {
  if (
    drills === undefined ||
    !featureEnabled(drills.environment, databaseBackupsFlag)
  ) {
    return undefined;
  }
  return await drills.evidence.read();
}

export function drillStatusOf(
  evidence: readonly DrillEvidenceRecord[],
  database: string,
  now: Date,
): DrillStatus {
  let latest: DrillEvidenceRecord | undefined;
  for (const record of evidence) {
    if (record.source !== "weekly-canary" || record.database !== database) {
      continue;
    }
    if (
      latest === undefined ||
      Date.parse(record.time) > Date.parse(latest.time)
    ) {
      latest = record;
    }
  }
  if (latest === undefined) {
    return "none";
  }
  if (latest.result === "failed") {
    return "failed";
  }
  if (now.getTime() - Date.parse(latest.time) > weeklyDrillWindowMs) {
    return "missed";
  }
  return "passed";
}

export function freshnessRecordOf(
  manifest: BackupManifest,
  body: Buffer,
  drills?: readonly DrillEvidenceRecord[],
): FreshnessRecord {
  const record: FreshnessRecord = {
    database: manifest.contents.cluster,
    manifestDigest: manifest.artifact.sha256,
    sizeBytes: manifest.artifact.bytes,
    time: manifest.createdAt,
    uploadDigest: sha256(body),
    uploadSizeBytes: body.byteLength,
  };
  if (drills === undefined) {
    return record;
  }
  return {
    ...record,
    drillStatus: drillStatusOf(
      drills,
      record.database,
      new Date(manifest.createdAt),
    ),
  };
}
