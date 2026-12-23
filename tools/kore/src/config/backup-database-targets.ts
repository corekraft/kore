import { canaryClaim } from "./canary-claim.js";
import type { SchemaNode } from "./schema-subset.js";
import type { BackupDatabaseTarget, BackupDeclaration } from "./types.js";

const segment: SchemaNode = {
  type: "string",
  pattern: "^[a-z0-9][a-z0-9_-]{0,62}$",
};

export const databaseTargetsSchema: SchemaNode = {
  type: "array",
  items: {
    type: "object",
    required: ["database", "bucket", "credentials", "servicePath"],
    properties: {
      database: {
        type: "string",
        pattern: "^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$",
      },
      bucket: { type: "string", pattern: "^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$" },
      credentials: {
        type: "object",
        required: ["secret"],
        properties: { secret: { type: "string" } },
      },
      servicePath: {
        type: "object",
        required: ["organization", "suborganization", "service"],
        properties: {
          organization: segment,
          suborganization: segment,
          service: segment,
        },
      },
    },
  },
};

const credentialNamePattern = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

export function credentialNameErrors(secret: unknown, field: string): string[] {
  if (typeof secret !== "string" || credentialNamePattern.test(secret)) {
    return [];
  }
  return [
    `${field} is not a name. Use only the name of the stored credential: lowercase letters, digits and hyphens, at most 63 characters. The credential value never goes in the overlay or in git, and this message does not print it.`,
  ];
}

function secretErrors(
  entry: BackupDatabaseTarget,
  field: string,
  shared: string | undefined,
): string[] {
  const secret = entry.credentials?.secret;
  if (secret === undefined) {
    return [];
  }
  if (secret === shared) {
    return [
      `${field} is the Secret of backup.target: name a Secret that holds the key of this bucket only`,
    ];
  }
  if (typeof secret === "string" && secret.endsWith("-backup")) {
    return [
      `${field} ends in -backup, the name of the password copy of a database in the backup namespace, so the key could overwrite a password: use another name, for example ${entry.database}-backup-write`,
    ];
  }
  return credentialNameErrors(secret, field);
}

function entryErrors(
  entry: BackupDatabaseTarget,
  index: number,
  target: BackupDeclaration["target"] | undefined,
): string[] {
  const field = `backup.databaseTargets[${index}]`;
  const errors = secretErrors(
    entry,
    `${field}.credentials.secret`,
    target?.credentials?.secret,
  );
  if (entry.bucket !== undefined && entry.bucket === target?.bucket) {
    errors.push(
      `${field}.bucket is the bucket of backup.target: name the database's own bucket, or remove the entry to use the shared one`,
    );
  }
  if (entry.database === canaryClaim.name) {
    errors.push(
      `${field} names ${canaryClaim.name}: the weekly restore drill reads that database from backup.target, so remove the entry`,
    );
  }
  return errors;
}

export function databaseTargetErrors(
  declared: BackupDeclaration | undefined,
): string[] {
  const listed: unknown = declared?.databaseTargets;
  if (!Array.isArray(listed)) {
    return [];
  }
  const seen = new Set<string>();
  const secretOwners = new Map<string, string>();
  return listed.flatMap((entry: BackupDatabaseTarget | null, index) => {
    if (typeof entry !== "object" || entry === null) {
      return [];
    }
    const { database } = entry;
    const errors = entryErrors(entry, index, declared?.target);
    if (typeof database !== "string") {
      return errors;
    }
    if (seen.has(database)) {
      errors.push(
        `backup.databaseTargets names ${database} twice: a database is backed up to one bucket, so keep one entry for it`,
      );
    }
    const secret: unknown = entry.credentials?.secret;
    const owner =
      typeof secret === "string" ? secretOwners.get(secret) : undefined;
    if (owner !== undefined && owner !== database) {
      errors.push(
        `backup.databaseTargets[${index}].credentials.secret is also the Secret of ${owner}: give each database a Secret of its own, for example ${database}-backup-write`,
      );
    }
    if (typeof secret === "string" && owner === undefined) {
      secretOwners.set(secret, database);
    }
    seen.add(database);
    return errors;
  });
}
