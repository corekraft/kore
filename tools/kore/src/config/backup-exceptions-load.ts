import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  backupExceptionErrors,
  backupExceptionRecord,
  duplicateBackupExceptionErrors,
  type BackupException,
  type BackupExceptionClaim,
  type BackupExceptionInput,
  type BackupExceptionPath,
} from "./backup-exceptions.js";
import { parseRecord } from "./yaml-record.js";

export interface BackupExceptionLoadOptions {
  deliveredClaims?: readonly BackupExceptionClaim[] | undefined;
}

interface ExceptionLocation {
  file: string;
  path: BackupExceptionPath;
}

const yamlSuffix = ".yaml";

function hasCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === code
  );
}

async function entriesOf(directory: string): Promise<string[]> {
  try {
    return (await readdir(directory)).sort();
  } catch (error) {
    if (hasCode(error, "ENOENT")) {
      return [];
    }
    throw new Error(
      `${directory} is unreadable (${String(error)}); restore read access to the backup-exception records, or remove them`,
      { cause: error },
    );
  }
}

async function exceptionLocations(
  root: string,
  environment: string,
): Promise<ExceptionLocation[]> {
  const base = `infra/environments/${environment}/backup-exceptions`;
  const locations: ExceptionLocation[] = [];
  for (const kind of await entriesOf(join(root, base))) {
    if (kind.startsWith(".")) {
      continue;
    }
    for (const namespace of await entriesOf(join(root, base, kind))) {
      if (namespace.startsWith(".")) {
        continue;
      }
      const relative = `${base}/${kind}/${namespace}`;
      for (const entry of await entriesOf(join(root, relative))) {
        if (entry.startsWith(".") || !entry.endsWith(yamlSuffix)) {
          continue;
        }
        const name = entry.slice(0, -yamlSuffix.length);
        locations.push({
          file: `${relative}/${entry}`,
          path: { environment, kind, namespace, name },
        });
      }
    }
  }
  return locations;
}

async function recordText(root: string, file: string): Promise<string> {
  try {
    return await readFile(join(root, file), "utf8");
  } catch (error) {
    throw new Error(
      `${file} is unreadable (${String(error)}); restore read access to the backup-exception record, or remove it`,
      { cause: error },
    );
  }
}

async function parseManifest(root: string, file: string): Promise<unknown> {
  const text = await recordText(root, file);
  try {
    return await parseRecord(file, text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}; fix the YAML so it parses`, { cause: error });
  }
}

function inputOf(
  location: ExceptionLocation,
  environment: string,
  manifest: unknown,
  options: BackupExceptionLoadOptions,
): BackupExceptionInput {
  return {
    file: location.file,
    environment,
    path: location.path,
    manifest,
    deliveredClaims: options.deliveredClaims,
  };
}

export async function loadBackupExceptions(
  root: string,
  environment: string,
  options: BackupExceptionLoadOptions = {},
): Promise<BackupException[]> {
  const records: BackupException[] = [];
  const errors: string[] = [];
  for (const location of await exceptionLocations(root, environment)) {
    const manifest = await parseManifest(root, location.file);
    const input = inputOf(location, environment, manifest, options);
    const recordErrors = backupExceptionErrors(input);
    if (recordErrors.length > 0) {
      errors.push(...recordErrors);
      continue;
    }
    records.push(backupExceptionRecord(input));
  }
  errors.push(...duplicateBackupExceptionErrors(records));
  if (errors.length > 0) {
    throw new Error(errors.join("\n"));
  }
  return records;
}
