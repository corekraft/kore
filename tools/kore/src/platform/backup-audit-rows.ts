import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  backupFreshnessStatus,
  type BackupFreshnessStatus,
} from "./backup-freshness-status.js";
import {
  backupUnprotectedStatus,
  type BackupUnprotectedStatus,
} from "./backup-unprotected-status.js";

export type BackupAuditRow = BackupFreshnessStatus | BackupUnprotectedStatus;

export async function backupAuditRows(
  repository: Repository,
  runner: Runner,
): Promise<BackupAuditRow[]> {
  const freshness = await backupFreshnessStatus(repository, runner);
  const unprotected = await backupUnprotectedStatus(repository);
  return [freshness, unprotected].filter(
    (row): row is BackupAuditRow => row !== undefined,
  );
}
