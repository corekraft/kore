import {
  databaseBackupsFlag,
  databaseRecoveryPointMinutes,
  readFreshness,
  type FreshnessRecord,
} from "../cluster/index.js";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";

export const backupFreshnessStatusName = "backup-freshness";

const interimNote =
  "The target is interim: the mechanics are proven, the copies are not off-host";

export function labelForTarget(
  text: string,
  targetKind: "interim" | "off-host" | undefined,
): string {
  return targetKind === "interim" ? `${text}. ${interimNote}` : text;
}

export interface DatabaseFreshness {
  database: string;
  status: "fresh" | "stale" | "absent" | "unreadable";
  ageMinutes: number | null;
}

export interface BackupFreshnessStatus {
  name: string;
  namespace: string;
  status: "ready" | "degraded";
  detail: string;
  backup?: {
    targetKind?: "interim" | "off-host" | undefined;
    recoveryPointMinutes: number;
    databases: DatabaseFreshness[];
  };
}

export async function backupFreshnessStatus(
  repository: Repository,
  runner: Runner,
  now: Date = new Date(),
): Promise<BackupFreshnessStatus | undefined> {
  if (!featureEnabled(repository.environment, databaseBackupsFlag)) {
    return undefined;
  }
  const facts = repository.backupFacts;
  const databases = [
    ...new Set(
      Object.values(facts?.services ?? {}).flatMap(
        (fact) => fact.backedUpDatabases ?? [],
      ),
    ),
  ].sort();
  return await freshnessRow(
    repository,
    runner,
    databases,
    facts?.targetKind,
    now,
  );
}

function freshnessOf(
  database: string,
  current: FreshnessRecord | undefined,
  now: Date,
): DatabaseFreshness {
  if (current === undefined) {
    return { database, status: "absent", ageMinutes: null };
  }
  const successMs = Date.parse(current.time);
  if (!Number.isFinite(successMs)) {
    return { database, status: "unreadable", ageMinutes: null };
  }
  const ageMinutes = Math.max(
    0,
    Math.floor((now.getTime() - successMs) / 60_000),
  );
  return {
    database,
    status: ageMinutes > databaseRecoveryPointMinutes ? "stale" : "fresh",
    ageMinutes,
  };
}

function problemOf({
  database,
  status,
  ageMinutes,
}: DatabaseFreshness): string[] {
  if (status === "absent") {
    return [`${database} has no success recorded`];
  }
  if (status === "unreadable") {
    return [`${database}'s success time is not a date`];
  }
  if (status === "stale") {
    return [
      `${database}'s newest success is ${ageMinutes} minutes old, older than the ${databaseRecoveryPointMinutes}-minute recovery point`,
    ];
  }
  return [];
}

async function freshnessRow(
  repository: Repository,
  runner: Runner,
  databases: string[],
  targetKind: "interim" | "off-host" | undefined,
  now: Date,
): Promise<BackupFreshnessStatus> {
  const { environment } = repository;
  const name = backupFreshnessStatusName;
  const recoveryPointMinutes = databaseRecoveryPointMinutes;
  const labelled = (text: string) => labelForTarget(text, targetKind);
  if (databases.length === 0) {
    return {
      name,
      namespace: "cluster",
      status: "degraded",
      detail: labelled(
        `no database is backed up in ${environment.name}: declare backup: true on a database, and a backup.target in the environment overlay`,
      ),
      backup: { targetKind, recoveryPointMinutes, databases: [] },
    };
  }
  let records: Map<string, FreshnessRecord>;
  try {
    records = await readFreshness(runner, environment.kubeContext);
  } catch (error) {
    return {
      name,
      namespace: "cluster",
      status: "degraded",
      detail: labelled(errorMessage(error)),
      backup: {
        targetKind,
        recoveryPointMinutes,
        databases: databases.map((database) => ({
          database,
          status: "unreadable",
          ageMinutes: null,
        })),
      },
    };
  }
  const checked = databases.map((database) =>
    freshnessOf(database, records.get(database), now),
  );
  const backup = { targetKind, recoveryPointMinutes, databases: checked };
  const problems = checked.flatMap(problemOf);
  if (problems.length === 0) {
    return {
      name,
      namespace: "cluster",
      status: "ready",
      detail: labelled(
        `every backed-up database has a success within the ${recoveryPointMinutes}-minute recovery point`,
      ),
      backup,
    };
  }
  return {
    name,
    namespace: "cluster",
    status: "degraded",
    detail: labelled(
      `${problems.join("; ")}. Run kore data backup --environment ${environment.name}`,
    ),
    backup,
  };
}
