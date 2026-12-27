import { type DatabaseEntry, backedUpDatabases } from "./database-backup.js";
import { serviceHasData } from "./service-data.js";
import type { BackupFacts } from "./types.js";

export interface ServiceFactRecord {
  name: string;
  manifest: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDatabaseEntry = (entry: unknown): entry is DatabaseEntry =>
  isRecord(entry) && typeof entry.name === "string";

function backedUpDatabaseNames(manifest: unknown): string[] | undefined {
  if (!isRecord(manifest) || !isRecord(manifest.spec)) {
    return undefined;
  }
  const databases = manifest.spec.databases;
  const entries = Array.isArray(databases)
    ? databases.filter(isDatabaseEntry)
    : [];
  return backedUpDatabases({ databases: entries }).map(
    (database) => database.name,
  );
}

export function unprotectedDatabaseNames(
  records: readonly ServiceFactRecord[],
): string[] {
  return records.flatMap(({ manifest }) => {
    if (!isRecord(manifest) || !isRecord(manifest.spec)) {
      return [];
    }
    const databases = manifest.spec.databases;
    const entries = Array.isArray(databases)
      ? databases.filter(isDatabaseEntry)
      : [];
    const protectedNames = new Set(
      backedUpDatabases({ databases: entries }).map((entry) => entry.name),
    );
    return entries
      .filter((entry) => !protectedNames.has(entry.name))
      .map((entry) => entry.name);
  });
}

export function backupFacts(
  targetKind: BackupFacts["targetKind"],
  records: readonly ServiceFactRecord[],
): BackupFacts {
  const services: BackupFacts["services"] = {};
  for (const record of records) {
    const hasData = serviceHasData(record.manifest);
    const databases = backedUpDatabaseNames(record.manifest);
    services[record.name] =
      databases === undefined
        ? { hasData }
        : { hasData, backedUpDatabases: databases };
  }
  return { targetKind, services };
}

function declaredBackupNames(manifest: unknown): string[] {
  if (!isRecord(manifest) || !isRecord(manifest.spec)) {
    return [];
  }
  const databases = manifest.spec.databases;
  return Array.isArray(databases)
    ? databases
        .filter(isDatabaseEntry)
        .filter((entry) => entry.backup === true)
        .map((entry) => entry.name)
    : [];
}

export function backupGaps(
  records: readonly ServiceFactRecord[],
  facts: BackupFacts,
): string[] {
  return records.flatMap(({ name, manifest }) => {
    const held = facts.services[name]?.backedUpDatabases ?? [];
    return declaredBackupNames(manifest)
      .filter((database) => !held.includes(database))
      .map(
        (database) =>
          `the backup facts do not hold database ${database} of service ${name}, but its record sets backup: true, so the daily backup would skip it. The facts come from the records the environment delivers: fix the record, or set database-backups off until the facts hold the database`,
      );
  });
}
