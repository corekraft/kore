import {
  featureEnabled,
  loadUnprotectedDatabases,
  type Repository,
} from "../config/index.js";
import { databaseBackupsFlag } from "../cluster/index.js";
import { labelForTarget } from "./backup-freshness-status.js";

export const backupUnprotectedRowName = "backup-unprotected";

export interface BackupUnprotectedStatus {
  name: string;
  namespace: string;
  status: "ready" | "degraded";
  detail: string;
  unprotected: string[];
}

export async function backupUnprotectedStatus(
  repository: Repository,
): Promise<BackupUnprotectedStatus | undefined> {
  const backupsOn = featureEnabled(repository.environment, databaseBackupsFlag);
  if (!backupsOn) {
    return undefined;
  }
  const unprotected = await loadUnprotectedDatabases(
    repository.root,
    repository.environment,
  );
  if (unprotected === undefined) {
    return undefined;
  }
  const identity = { name: backupUnprotectedRowName, namespace: "cluster" };
  const labelled = (text: string) =>
    labelForTarget(text, repository.backupFacts?.targetKind);
  if (unprotected.length === 0) {
    return {
      ...identity,
      status: "ready",
      detail: labelled("every declared database is backed up"),
      unprotected,
    };
  }
  const verb = unprotected.length === 1 ? "is" : "are";
  return {
    ...identity,
    status: "degraded",
    detail: labelled(
      `${unprotected.join(", ")} ${verb} declared but not backed up. Set backup: true on each database to protect it`,
    ),
    unprotected,
  };
}
