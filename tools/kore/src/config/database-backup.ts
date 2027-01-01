import {
  isBackupExceptionActive,
  type BackupException,
} from "./backup-exceptions.js";
import { canaryClaim } from "./canary-claim.js";
import { serviceNamespace } from "./service-namespace.js";

export interface DatabaseEntry {
  name: string;
  version: number;
  size: string;
  retentionPolicy: "Delete" | "Retain";
  backup?: boolean;
}

export interface ServiceDatabases {
  databases?: readonly DatabaseEntry[];
}

export const platformOwnedDatabases: readonly string[] = [
  "keycloak-db",
  canaryClaim.name,
];

export function backedUpDatabases(spec: ServiceDatabases): DatabaseEntry[] {
  return (spec.databases ?? []).filter(
    (database) =>
      database.backup === true ||
      platformOwnedDatabases.includes(database.name),
  );
}

export interface DatabaseBackupInput {
  file: string;
  manifest: unknown;
  backupTargetDeclared: boolean;
  backupExceptions?: readonly BackupException[] | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function declaredEntries(manifest: unknown): Record<string, unknown>[] {
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  const databases = isRecord(spec) ? spec.databases : undefined;
  if (!Array.isArray(databases)) {
    return [];
  }
  return databases.filter(
    (entry): entry is Record<string, unknown> =>
      isRecord(entry) && typeof entry.name === "string",
  );
}

const environmentInFile = /infra\/environments\/([^/]+)\/services\/[^/]+$/;

function serviceNameOf(manifest: unknown): string | undefined {
  const metadata = isRecord(manifest) ? manifest.metadata : undefined;
  const name = isRecord(metadata) ? metadata.name : undefined;
  return typeof name === "string" ? name : undefined;
}

function claimNamespaceOf(
  file: string,
  manifest: unknown,
): string | undefined {
  const environment = environmentInFile.exec(file)?.[1];
  const service = serviceNameOf(manifest);
  if (environment === undefined || service === undefined) {
    return undefined;
  }
  return serviceNamespace(service, environment);
}

function exceptionClaimNames(input: DatabaseBackupInput): {
  active: Set<string>;
  expired: Set<string>;
} {
  const namespace = claimNamespaceOf(input.file, input.manifest);
  const active = new Set<string>();
  const expired = new Set<string>();
  if (namespace === undefined) {
    return { active, expired };
  }
  for (const record of input.backupExceptions ?? []) {
    if (
      record.claim.kind !== "database" ||
      record.claim.namespace !== namespace
    ) {
      continue;
    }
    if (isBackupExceptionActive(record)) {
      active.add(record.claim.name);
    } else {
      expired.add(record.claim.name);
    }
  }
  return { active, expired };
}

function noBackupError(input: DatabaseBackupInput, name: string): string {
  const { file, manifest } = input;
  const environment = environmentInFile.exec(file)?.[1] ?? "<environment>";
  const service = serviceNameOf(manifest);
  const namespace =
    service === undefined || environment === "<environment>"
      ? "<namespace>"
      : serviceNamespace(service, environment);
  return `${file}: database ${name} is Retain with no backup: true and no active BackupException for database claim ${namespace}/${name}; set spec.databases[].backup to true, or add a BackupException at infra/environments/${environment}/backup-exceptions/database/${namespace}/${name}.yaml whose reviewDate has not expired`;
}

export function databaseBackupErrors(input: DatabaseBackupInput): string[] {
  const { file, manifest, backupTargetDeclared } = input;
  const { active, expired } = exceptionClaimNames(input);
  const errors: string[] = [];
  for (const entry of declaredEntries(manifest)) {
    const name = String(entry.name);
    if (entry.backup !== true) {
      const retained = entry.retentionPolicy === "Retain";
      const expiredException =
        retained &&
        !platformOwnedDatabases.includes(name) &&
        expired.has(name) &&
        !active.has(name);
      if (expiredException) {
        errors.push(noBackupError(input, name));
      }
      continue;
    }
    if (entry.retentionPolicy === "Delete") {
      errors.push(
        `${file}: database ${name} sets backup: true with retentionPolicy: Delete; a claim declared disposable cannot also be protected: set retentionPolicy: Retain, or backup: false (ADR 0155)`,
      );
    }
    if (!backupTargetDeclared) {
      errors.push(
        `${file}: database ${name} sets backup: true, but the overlay declares no backup.target, so there is nowhere to back it up: declare backup.target in the environment overlay, or set backup: false (ADR 0155)`,
      );
    }
  }
  return errors;
}
