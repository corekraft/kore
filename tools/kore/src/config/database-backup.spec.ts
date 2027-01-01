import { afterEach, expect, test, vi } from "vitest";
import type { BackupException } from "./backup-exceptions.js";
import {
  backedUpDatabases,
  databaseBackupErrors,
  type DatabaseEntry,
  platformOwnedDatabases,
} from "./database-backup.js";

const file = "infra/environments/vps/services/leads.json";

function entry(
  fields: Partial<DatabaseEntry> & { name: string },
): DatabaseEntry {
  return {
    version: 17,
    size: "10Gi",
    retentionPolicy: "Retain",
    ...fields,
  };
}

function manifest(databases: unknown): unknown {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name: "leads" },
    spec: { organization: "platform", environments: ["vps"], databases },
  };
}

function exception(overrides: Partial<BackupException> = {}): BackupException {
  return {
    file: "infra/environments/vps/backup-exceptions/database/leads--vps/leads-db.yaml",
    environment: "vps",
    name: "leads-db",
    claim: { kind: "database", namespace: "leads--vps", name: "leads-db" },
    reason: "the leads report copy can be rebuilt from source",
    owner: "data-lead",
    reviewDate: "2026-07-31",
    acceptedDataLoss: "7 days of lead exports",
    ...overrides,
  };
}

const noBackupMessage = `${file}: database leads-db is Retain with no backup: true and no active BackupException for database claim leads--vps/leads-db; set spec.databases[].backup to true, or add a BackupException at infra/environments/vps/backup-exceptions/database/leads--vps/leads-db.yaml whose reviewDate has not expired`;

afterEach(() => {
  vi.useRealTimers();
});

test("a database that is not opted in is not backed up, and a silent one is not either", () => {
  const databases = [
    entry({ name: "leads-db", backup: false }),
    entry({ name: "reports-db" }),
  ];
  expect(backedUpDatabases({ databases })).toEqual([]);
});

test("a database that opts in with backup true is backed up, and nothing else of the record is", () => {
  const leads = entry({ name: "leads-db", backup: true });
  const reports = entry({ name: "reports-db", backup: false });
  expect(backedUpDatabases({ databases: [leads, reports] })).toEqual([leads]);
});

test("a platform-owned database is backed up without an opt-in, as Keycloak's is", () => {
  const keycloak = entry({ name: "keycloak-db" });
  expect(backedUpDatabases({ databases: [keycloak] })).toEqual([keycloak]);
});

test("the canary claim joins the platform-owned databases beside Keycloak's, and is backed up without an opt-in", () => {
  expect(platformOwnedDatabases).toEqual(["keycloak-db", "canary-db"]);
  const canary = entry({ name: "canary-db" });
  expect(backedUpDatabases({ databases: [canary] })).toEqual([canary]);
});

test("a record with no database entry has no database backed up", () => {
  expect(backedUpDatabases({})).toEqual([]);
});

test("an active exception passes the database backup rule for a backup false claim, and leaves backedUpDatabases empty", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-15T12:00:00Z"));
  const databases = [entry({ name: "leads-db", backup: false })];
  expect(backedUpDatabases({ databases })).toEqual([]);
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest(databases),
      backupTargetDeclared: false,
      backupExceptions: [exception()],
    }),
  ).toEqual([]);
});

test("an expired exception makes the rule refuse that claim, naming the file, the field and the fix", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-08-01T00:00:00Z"));
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest([entry({ name: "leads-db", backup: false })]),
      backupTargetDeclared: true,
      backupExceptions: [exception()],
    }),
  ).toEqual([noBackupMessage]);
});

test("an expired exception for another namespace does not refuse this claim", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-08-01T00:00:00Z"));
  const other = exception({
    claim: { kind: "database", namespace: "other--vps", name: "leads-db" },
  });
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest([entry({ name: "leads-db", backup: false })]),
      backupTargetDeclared: true,
      backupExceptions: [other],
    }),
  ).toEqual([]);
});

test("a Retain database with backup off is accepted, with or without a backup target", () => {
  const databases = [entry({ name: "leads-db", backup: false })];
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest(databases),
      backupTargetDeclared: false,
    }),
  ).toEqual([]);
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest(databases),
      backupTargetDeclared: true,
    }),
  ).toEqual([]);
});

test("a record with no databases, or a silent database, is accepted: silence is never an error", () => {
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest(undefined),
      backupTargetDeclared: false,
    }),
  ).toEqual([]);
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest([entry({ name: "leads-db" })]),
      backupTargetDeclared: false,
    }),
  ).toEqual([]);
});

test("a Retain database with backup true and a declared backup target is accepted", () => {
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest([entry({ name: "leads-db", backup: true })]),
      backupTargetDeclared: true,
    }),
  ).toEqual([]);
});

test("backup true on a Delete claim is refused, saying a disposable claim cannot also be protected", () => {
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest([
        entry({
          name: "leads-db",
          backup: true,
          retentionPolicy: "Delete",
        }),
      ]),
      backupTargetDeclared: true,
    }),
  ).toEqual([
    `${file}: database leads-db sets backup: true with retentionPolicy: Delete; a claim declared disposable cannot also be protected: set retentionPolicy: Retain, or backup: false (ADR 0155)`,
  ]);
});

test("backup true with no backup target in the overlay is refused, naming the database and the fix", () => {
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest([entry({ name: "leads-db", backup: true })]),
      backupTargetDeclared: false,
    }),
  ).toEqual([
    `${file}: database leads-db sets backup: true, but the overlay declares no backup.target, so there is nowhere to back it up: declare backup.target in the environment overlay, or set backup: false (ADR 0155)`,
  ]);
});

test("a Delete claim with backup true and no target reports both refusals", () => {
  const errors = databaseBackupErrors({
    file,
    manifest: manifest([
      entry({ name: "leads-db", backup: true, retentionPolicy: "Delete" }),
    ]),
    backupTargetDeclared: false,
  });
  expect(errors).toHaveLength(2);
});

test("a manifest that is not a record, or whose spec is not one, has no database rules to run", () => {
  expect(
    databaseBackupErrors({
      file,
      manifest: "not a record",
      backupTargetDeclared: false,
    }),
  ).toEqual([]);
  expect(
    databaseBackupErrors({
      file,
      manifest: { spec: null },
      backupTargetDeclared: false,
    }),
  ).toEqual([]);
});

test("a database entry that is not an object is skipped, leaving the schema to name it", () => {
  expect(
    databaseBackupErrors({
      file,
      manifest: manifest(["leads-db"]),
      backupTargetDeclared: false,
    }),
  ).toEqual([]);
});
