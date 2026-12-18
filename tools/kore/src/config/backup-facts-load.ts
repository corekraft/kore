import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  backupFacts,
  unprotectedDatabaseNames,
  type ServiceFactRecord,
} from "./backup-facts.js";
import type { BackupFacts, Environment } from "./types.js";

const specSuffix = ".json";
const releaseSuffix = ".release.json";

export async function loadBackupFacts(
  root: string,
  environment: Environment,
): Promise<BackupFacts | undefined> {
  const target = environment.backup?.target;
  if (!backupsOn(environment) || target === undefined) {
    return undefined;
  }
  return backupFacts(
    target.kind,
    await readRecords(servicesOf(root, environment)),
  );
}

export async function loadUnprotectedDatabases(
  root: string,
  environment: Environment,
): Promise<string[] | undefined> {
  if (!backupsOn(environment) || environment.backup?.target === undefined) {
    return undefined;
  }
  return unprotectedDatabaseNames(
    await readRecords(servicesOf(root, environment)),
  );
}

function backupsOn(environment: Environment): boolean {
  return environment.features?.["database-backups"] === true;
}

function servicesOf(root: string, environment: Environment): string {
  return join(root, "infra/environments", environment.name, "services");
}

async function readRecords(directory: string): Promise<ServiceFactRecord[]> {
  let entries: string[];
  try {
    entries = await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }
    throw unreadable(directory, error);
  }
  const records: ServiceFactRecord[] = [];
  for (const entry of entries.sort()) {
    if (
      entry.startsWith(".") ||
      !entry.endsWith(specSuffix) ||
      entry.endsWith(releaseSuffix)
    ) {
      continue;
    }
    records.push({
      name: entry.slice(0, -specSuffix.length),
      manifest: await readManifest(join(directory, entry)),
    });
  }
  return records;
}

async function readManifest(path: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw unreadable(path, error);
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function unreadable(path: string, cause: unknown): Error {
  return new Error(
    `${path} is unreadable (${String(cause)}); restore read access to the environment's service records, or turn database-backups off until they can be read (ADR 0155)`,
    { cause },
  );
}
