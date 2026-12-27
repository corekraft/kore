import { expect, test } from "vitest";
import { databaseTargetErrors } from "./backup-database-targets.js";
import { backupSchema } from "./backup-target.js";
import { canaryClaim } from "./canary-claim.js";
import { malformed } from "./config-support.js";
import { schemaErrors } from "./schema-subset.js";
import type { BackupDatabaseTarget, BackupDeclaration } from "./types.js";

const flagger: BackupDatabaseTarget = {
  database: "flag-service-db",
  bucket: "kore-flagger-backups",
  credentials: { secret: "flagger-backup-write" },
  servicePath: {
    organization: "corekraft",
    suborganization: "platform",
    service: "flagger",
  },
};

function declaring(databaseTargets?: unknown): BackupDeclaration {
  return malformed<BackupDeclaration>({
    target: {
      endpoint: "https://s3.example.com",
      bucket: "kore-backups",
      region: "auto",
      pathStyle: true,
      credentials: { secret: "backup-write" },
      kind: "off-host",
    },
    retention: { daily: 14 },
    schedule: "03:30",
    ...(databaseTargets === undefined ? {} : { databaseTargets }),
  });
}

const shapeErrors = (databaseTargets: unknown) =>
  schemaErrors(backupSchema, declaring(databaseTargets), "backup");

test("a declaration with no database target, and one that gives a database its own bucket, credential and path, are both accepted", () => {
  for (const declared of [declaring(), declaring([flagger])]) {
    expect(databaseTargetErrors(declared)).toEqual([]);
    expect(schemaErrors(backupSchema, declared, "backup")).toEqual([]);
  }
});

test("a database target that misses its bucket, its credential or its path is refused by field, since the job could only guess the rest", () => {
  for (const field of ["bucket", "credentials", "servicePath"]) {
    expect(shapeErrors([{ ...flagger, [field]: undefined }]).join()).toContain(
      `backup.databaseTargets[0].${field}`,
    );
  }
});

test("a database target takes no endpoint of its own, since it shares the endpoint of backup.target", () => {
  expect(
    shapeErrors([{ ...flagger, endpoint: "https://other.example.com" }]).join(),
  ).toContain(
    "backup.databaseTargets[0].endpoint is not a field of this record",
  );
});

test("a path part that could leave its prefix is refused by field", () => {
  const servicePath = { ...flagger.servicePath, service: "../other" };
  expect(shapeErrors([{ ...flagger, servicePath }]).join()).toContain(
    "backup.databaseTargets[0].servicePath.service must match",
  );
});

test("a credentials reference that holds a value is refused by field, and the message does not print the value", () => {
  const errors = databaseTargetErrors(
    declaring([{ ...flagger, credentials: { secret: "AKIAEXAMPLE/secret" } }]),
  );
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain(
    "backup.databaseTargets[0].credentials.secret is not a name",
  );
  expect(errors[0]).not.toContain("AKIAEXAMPLE");
});

test("two targets for one database are refused, since a backup goes to one bucket", () => {
  expect(
    databaseTargetErrors(
      declaring([flagger, { ...flagger, bucket: "other-backups" }]),
    ),
  ).toEqual([
    "backup.databaseTargets names flag-service-db twice: a database is backed up to one bucket, so keep one entry for it",
  ]);
});

test("a target that repeats the shared bucket or the shared credential is refused, since it would separate nothing", () => {
  expect(
    databaseTargetErrors(declaring([{ ...flagger, bucket: "kore-backups" }])),
  ).toEqual([
    "backup.databaseTargets[0].bucket is the bucket of backup.target: name the database's own bucket, or remove the entry to use the shared one",
  ]);
  expect(
    databaseTargetErrors(
      declaring([{ ...flagger, credentials: { secret: "backup-write" } }]),
    ),
  ).toEqual([
    "backup.databaseTargets[0].credentials.secret is the Secret of backup.target: name a Secret that holds the key of this bucket only",
  ]);
});

test("a credential Secret with the name of a password copy is refused for every database, since the key would overwrite that password", () => {
  for (const secret of ["flag-service-db-backup", "leads-db-backup"]) {
    expect(
      databaseTargetErrors(
        declaring([{ ...flagger, credentials: { secret } }]),
      ),
    ).toEqual([
      "backup.databaseTargets[0].credentials.secret ends in -backup, the name of the password copy of a database in the backup namespace, so the key could overwrite a password: use another name, for example flag-service-db-backup-write",
    ]);
  }
});

test("two targets that name one credential Secret are refused, since each bucket has a key of its own", () => {
  const second = { ...flagger, database: "leads-db" };
  for (const bucket of ["kore-flagger-backups", "leads-backups"]) {
    expect(
      databaseTargetErrors(declaring([flagger, { ...second, bucket }])),
    ).toEqual([
      "backup.databaseTargets[1].credentials.secret is also the Secret of flag-service-db: give each database a Secret of its own, for example leads-db-backup-write",
    ]);
  }
  expect(
    databaseTargetErrors(
      declaring([
        flagger,
        { ...second, credentials: { secret: "leads-db-backup-write" } },
      ]),
    ),
  ).toEqual([]);
});

test("the canary database takes no target of its own, since the weekly drill reads it from backup.target", () => {
  expect(
    databaseTargetErrors(
      declaring([{ ...flagger, database: canaryClaim.name }]),
    ).join(),
  ).toContain(
    "the weekly restore drill reads that database from backup.target",
  );
});

test("a list of the wrong shape is left to the schema check, and does not stop the validation", () => {
  for (const wrong of ["flagger", [null], [{}]]) {
    expect(() => databaseTargetErrors(declaring(wrong))).not.toThrow();
    expect(shapeErrors(wrong).length).toBeGreaterThan(0);
  }
});
