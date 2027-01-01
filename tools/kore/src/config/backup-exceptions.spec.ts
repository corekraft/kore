import { expect, test } from "vitest";
import {
  activeBackupExceptions,
  backupExceptionErrors,
  backupExceptionRecord,
  duplicateBackupExceptionErrors,
  isBackupExceptionActive,
  type BackupExceptionInput,
} from "./backup-exceptions.js";

const file =
  "infra/environments/vps/backup-exceptions/database/leads--vps/leads-db.yaml";

function validManifest() {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "BackupException",
    metadata: { name: "leads-db" },
    spec: {
      environment: "vps",
      claim: {
        kind: "database",
        namespace: "leads--vps",
        name: "leads-db",
      },
      reason: "the leads report copy can be rebuilt from source",
      owner: "data-lead",
      reviewDate: "2026-07-31",
      acceptedDataLoss: "7 days of lead exports",
    },
  };
}

function validInput(manifest: unknown = validManifest()): BackupExceptionInput {
  return {
    file,
    environment: "vps",
    path: {
      environment: "vps",
      kind: "database",
      namespace: "leads--vps",
      name: "leads-db",
    },
    manifest,
  };
}

test("an exception is active through its reviewDate in UTC and expired from the next day", () => {
  const record = backupExceptionRecord(validInput());
  expect(
    isBackupExceptionActive(record, new Date("2026-07-31T23:59:59Z")),
  ).toBe(true);
  expect(
    isBackupExceptionActive(record, new Date("2026-08-01T00:00:00Z")),
  ).toBe(false);
});

test("an expired record is inactive while an active record stays in the active list", () => {
  const record = backupExceptionRecord(validInput());
  expect(
    activeBackupExceptions([record], new Date("2026-08-01T00:00:00Z")),
  ).toEqual([]);
  expect(
    activeBackupExceptions([record], new Date("2026-07-31T00:00:00Z")),
  ).toEqual([record]);
});

test("the check rejects a record with an unknown field at each level, naming the file, the field and the fix", () => {
  const manifest = validManifest();
  const withUnknown = {
    ...manifest,
    extra: true,
    metadata: { ...manifest.metadata, extra: true },
    spec: {
      ...manifest.spec,
      extra: true,
      claim: { ...manifest.spec.claim, extra: true },
    },
  };
  const errors = backupExceptionErrors(validInput(withUnknown));
  expect(errors).toHaveLength(4);
  for (const field of [
    "extra",
    "metadata.extra",
    "spec.extra",
    "spec.claim.extra",
  ]) {
    const message = errors.find((error) =>
      error.startsWith(`${file}: ${field} is not`),
    );
    expect(message).toBe(
      `${file}: ${field} is not a field of a BackupException; remove it; allowed fields are apiVersion, kind, metadata.name, spec.environment, spec.claim, spec.reason, spec.owner, spec.reviewDate and spec.acceptedDataLoss`,
    );
  }
});

test("the check rejects a record whose name differs from its file stem, naming metadata.name and the fix", () => {
  const manifest = validManifest();
  const mismatched = {
    ...manifest,
    metadata: { ...manifest.metadata, name: "other-db" },
  };
  expect(backupExceptionErrors(validInput(mismatched))).toEqual([
    `${file}: metadata.name other-db must equal the file name leads-db; rename the record or the file so they match`,
  ]);
});

test("the check rejects two records for one claim, naming both files and the fix", () => {
  const record = backupExceptionRecord(validInput());
  const second = {
    ...record,
    file: "infra/environments/vps/backup-exceptions/database/leads--vps/leads-db-copy.yaml",
  };
  expect(duplicateBackupExceptionErrors([record, second])).toEqual([
    `${record.file} and ${second.file} both declare a BackupException for database/leads--vps/leads-db; one exception covers one claim only: keep one record and delete the other`,
  ]);
});

test("the check refuses a reviewDate that is not a real calendar day, rather than reading it as expired", () => {
  const manifest = validManifest();
  const invalid = {
    ...manifest,
    spec: { ...manifest.spec, reviewDate: "2026-02-30" },
  };
  expect(backupExceptionErrors(validInput(invalid))).toEqual([
    `${file}: spec.reviewDate must be a real calendar day in YYYY-MM-DD form; set spec.reviewDate to the day the exception must be reviewed, for example 2027-01-31`,
  ]);
});

test("the check refuses an empty owner and a multi-line owner, naming the field and the fix", () => {
  const manifest = validManifest();
  const empty = {
    ...manifest,
    spec: { ...manifest.spec, owner: "  " },
  };
  const multiline = {
    ...manifest,
    spec: { ...manifest.spec, owner: "data-lead\nbackup-team" },
  };
  expect(backupExceptionErrors(validInput(empty))).toEqual([
    `${file}: spec.owner must be a non-empty single-line string; write a value for spec.owner`,
  ]);
  expect(backupExceptionErrors(validInput(multiline))).toEqual([
    `${file}: spec.owner must be a non-empty single-line string; write a value for spec.owner`,
  ]);
});

test("the check refuses an exception for a claim absent from the delivered records, naming the claim and the fix", () => {
  const input = {
    ...validInput(),
    deliveredClaims: [
      {
        kind: "database" as const,
        namespace: "other--vps",
        name: "other-db",
      },
    ],
  };
  expect(backupExceptionErrors(input)).toEqual([
    `${file}: spec.claim database/leads--vps/leads-db is not a claim of vps's delivered records; write the exception for a delivered claim or remove this record`,
  ]);
});

test("an exception for a delivered claim passes the delivered-record check", () => {
  const input = {
    ...validInput(),
    deliveredClaims: [
      {
        kind: "database" as const,
        namespace: "leads--vps",
        name: "leads-db",
      },
    ],
  };
  expect(backupExceptionErrors(input)).toEqual([]);
});
