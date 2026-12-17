import { canaryClaim } from "./canary-claim.js";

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

export function databaseBackupErrors(input: DatabaseBackupInput): string[] {
  const { file, manifest, backupTargetDeclared } = input;
  const errors: string[] = [];
  for (const entry of declaredEntries(manifest)) {
    if (entry.backup !== true) {
      continue;
    }
    const name = String(entry.name);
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
