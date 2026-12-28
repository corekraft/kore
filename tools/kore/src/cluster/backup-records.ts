export const databaseBackupsFlag = "database-backups";

export const openbaoSnapshotsFlag = "openbao-snapshots";

export const backupJobNamespace = "kore-backup";

export const dailyBackupCronJob = "kore-backup-daily";

export const openbaoSnapshotCronJob = "kore-backup-openbao-snapshot";

export const openbaoSnapshotRole = "kore-openbao-snapshot";

export const weeklyRestoreDrillCronJob = "kore-backup-weekly-restore-drill";

export const freshnessNamespace = "kore-backup-freshness";

export const freshnessConfigMap = "kore-backup-freshness";

export const lastSuccessTimestampMetric =
  "kore:backup_last_success_timestamp_seconds";

export const lastSuccessSizeMetric = "kore:backup_last_success_size_bytes";

export type DrillStatus = "passed" | "failed" | "missed" | "none";

export const weeklyDrillWindowMs = 8 * 24 * 60 * 60 * 1000;

export const databaseRecoveryPointMinutes = 24 * 60;

export interface FreshnessRecord {
  database: string;
  manifestDigest: string;
  sizeBytes: number;
  time: string;
  uploadDigest?: string;
  uploadSizeBytes?: number;
  drillStatus?: DrillStatus;
}

export function isBackupRecord(value: unknown): value is FreshnessRecord {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const fields = value as Record<string, unknown>;
  return (
    typeof fields["database"] === "string" &&
    typeof fields["manifestDigest"] === "string" &&
    typeof fields["sizeBytes"] === "number" &&
    typeof fields["time"] === "string"
  );
}

export type RestorableVerdict =
  | { restorable: true; database: string }
  | { restorable: false; database: string; reason: string };

export class NotBuiltError extends Error {
  constructor(subject: string, flag: string, ticket: number) {
    super(
      `${subject} is not built yet: it is gated by the flag ${flag} and built by #${ticket}, so it refuses until then`,
    );
    this.name = "NotBuiltError";
  }
}

export function restorable(database: string): RestorableVerdict {
  return {
    restorable: false,
    database,
    reason: `the restorable rule (restorableBackup, built by #2535 on the decision of #1652) is not wired to the gates yet: they wait on the flag ${databaseBackupsFlag}, so no backup of ${database} is restorable until then`,
  };
}
