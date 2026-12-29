import { featureEnabled, type Environment } from "../config/index.js";
import { MANIFEST_SUFFIX, sha256 } from "./export-manifest.js";
import { LEDGER_PREFIX } from "./backup-layout.js";
import type { BackupManifest } from "./backup-manifest.js";
import type { OpenBaoSnapshotManifest } from "./backup-openbao-manifest.js";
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

const HOUR_MS = 60 * 60 * 1000;

export const LEDGER_FRESHNESS_WINDOW_MS = 48 * HOUR_MS;

const LEDGER_STAMP_FILE =
  /^(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z)\.jsonl\.age$/;

const LEDGER_STAMP_PARTS = /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})Z$/;

export function ledgerListPrefix(environment: string): string {
  return `${environment}/${LEDGER_PREFIX}/`;
}

function stampTime(stamp: string): number {
  return Date.parse(stamp.replace(LEDGER_STAMP_PARTS, "$1:$2:$3Z"));
}

export function newestListedLedgerCopy(
  environment: string,
  keys: readonly string[],
): Date | undefined {
  const prefix = ledgerListPrefix(environment);
  const listed = new Set(keys);
  let newest: number | undefined;
  for (const key of keys) {
    if (!key.startsWith(prefix)) {
      continue;
    }
    const stamp = LEDGER_STAMP_FILE.exec(key.slice(prefix.length))?.[1];
    if (stamp === undefined || !listed.has(`${key}${MANIFEST_SUFFIX}`)) {
      continue;
    }
    const time = stampTime(stamp);
    if (newest === undefined || time > newest) {
      newest = time;
    }
  }
  return newest === undefined ? undefined : new Date(newest);
}

export function ledgerCopyWarning(
  newest: Date | undefined,
  now: Date,
): string | undefined {
  if (
    newest === undefined ||
    now.getTime() - newest.getTime() <= LEDGER_FRESHNESS_WINDOW_MS
  ) {
    return undefined;
  }
  return `the newest listed stage ledger copy was made at ${newest.toISOString()}, more than ${LEDGER_FRESHNESS_WINDOW_MS / HOUR_MS} hours before this run at ${now.toISOString()}; a daily copy has been missed, so check the run log of kore-ledger-copy.timer with journalctl -u kore-ledger-copy.service on kore-agents`;
}

export function freshnessUnknownWarning(
  prefix: string,
  bucket: string,
): string {
  return `freshness unknown: the target denied the listing of ${prefix} in ${bucket}, so this run cannot tell how old the newest listed stage ledger copy is; the copy goes on; check that the write credential may list ${bucket}`;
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

export function openbaoSnapshotRecordOf(
  manifest: OpenBaoSnapshotManifest,
  body: Buffer,
): FreshnessRecord {
  return {
    database: manifest.contents.cluster,
    manifestDigest: manifest.artifact.sha256,
    sizeBytes: manifest.artifact.bytes,
    time: manifest.createdAt,
    uploadDigest: sha256(body),
    uploadSizeBytes: body.byteLength,
  };
}
