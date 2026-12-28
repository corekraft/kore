import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  backupFacts,
  backupGaps,
  unprotectedDatabaseNames,
  type ServiceFactRecord,
} from "./backup-facts.js";
import { serviceRecordFilesIn } from "./service-record-reader.js";
import { registrationManifest } from "./service-registrations.js";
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
  const records = await deliveredRecords(root, environment);
  const facts = backupFacts(target.kind, records);
  const gaps = backupGaps(records, facts);
  if (gaps.length > 0) {
    throw new Error(gaps.join("\n"));
  }
  return facts;
}

export async function loadUnprotectedDatabases(
  root: string,
  environment: Environment,
): Promise<string[] | undefined> {
  if (!backupsOn(environment) || environment.backup?.target === undefined) {
    return undefined;
  }
  return unprotectedDatabaseNames(await deliveredRecords(root, environment));
}

async function deliveredRecords(
  root: string,
  environment: Environment,
): Promise<ServiceFactRecord[]> {
  const own = await readRecords(servicesOf(root, environment));
  const named = new Set(own.map(({ name }) => name));
  const registered = await readRegistrations(root, environment.name);
  return [...registered.filter(({ name }) => !named.has(name)), ...own];
}

async function readRegistrations(
  root: string,
  environment: string,
): Promise<ServiceFactRecord[]> {
  const records: ServiceFactRecord[] = [];
  for (const relative of await registrationFiles(root, environment)) {
    if (isHidden(relative)) {
      continue;
    }
    const manifest = await readRegistrationManifest(root, relative);
    if (!namesEnvironment(manifest, environment)) {
      continue;
    }
    records.push({ name: serviceNameOf(manifest, relative), manifest });
  }
  return records;
}

async function registrationFiles(
  root: string,
  environment: string,
): Promise<string[]> {
  try {
    return await serviceRecordFilesIn(root, environment);
  } catch (error) {
    throw unreadableFolder(error);
  }
}

function unreadableFolder(error: unknown): unknown {
  const path = isRecord(error) ? error.path : undefined;
  return typeof path === "string" ? unreadable(path, error) : error;
}

function isHidden(relative: string): boolean {
  return relative.slice(relative.lastIndexOf("/") + 1).startsWith(".");
}

async function readRegistrationManifest(
  root: string,
  relative: string,
): Promise<unknown> {
  try {
    return await registrationManifest(root, relative);
  } catch (error) {
    if (isRecord(error) && typeof error.syscall === "string") {
      throw unreadable(join(root, relative), error);
    }
    throw error;
  }
}

function namesEnvironment(manifest: unknown, environment: string): boolean {
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  const environments = isRecord(spec) ? spec.environments : undefined;
  return !Array.isArray(environments) || environments.includes(environment);
}

function serviceNameOf(manifest: unknown, relative: string): string {
  const metadata = isRecord(manifest) ? manifest.metadata : undefined;
  const name = isRecord(metadata) ? metadata.name : undefined;
  if (typeof name !== "string") {
    throw new Error(
      `${relative}: the Service manifest needs metadata.name, a DNS label, so its backup facts can be named`,
    );
  }
  return name;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
