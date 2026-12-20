import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const chart = join(root, "infra/charts/platform-canary");

const auditTable = "canary_audit";
const auditTrigger = "canary_audit_append_only";
const auditGrant = { grantee: "canary_auditor", privilege: "SELECT" };
const auditRows = [
  { id: 1, label: "created" },
  { id: 2, label: "approved" },
  { id: 3, label: "closed" },
];

function renderCanary(databaseBackups: boolean): string {
  return execFileSync(
    "helm",
    [
      "template",
      "kore-platform-canary",
      chart,
      "--namespace",
      "backup-canary",
      "--set",
      `features.database-backups=${databaseBackups}`,
    ],
    { encoding: "utf8" },
  );
}

test("with database-backups off the chart renders no Job, so the canary seed stays dark", () => {
  expect(renderCanary(false)).not.toMatch(/^kind: Job$/m);
});

const environments = ["local", "vps", "managed-example", "nonprod", "prod"];

test("every overlay keeps the flag database-backups off, so the seed Job stays dark", async () => {
  for (const environment of environments) {
    const overlay = await readFile(
      join(root, "infra/environments", environment, "environment.yaml"),
      "utf8",
    );

    expect(overlay, `the ${environment} overlay`).toMatch(
      /"database-backups": false/,
    );
    expect(overlay, `the ${environment} overlay`).not.toMatch(
      /"database-backups": true/,
    );
  }
});

function seedJob(rendered: string): string {
  const job = rendered
    .split(/^---$/m)
    .find((document) => /^kind: Job$/m.test(document));
  expect(job, "the platform-canary chart renders one Job").toBeDefined();
  return job!;
}

test("the seed Job inserts exactly alpha, bravo and charlie into the canary database", () => {
  const job = seedJob(renderCanary(true));
  const rows = [...job.matchAll(/VALUES ((?:\('[^']+'\),? ?)+)/g)]
    .flatMap((match) => [...match[1]!.matchAll(/'([^']+)'/g)])
    .map((match) => match[1]);

  expect(rows).toStrictEqual(["alpha", "bravo", "charlie"]);
});

test("a retried seed Job ignores each row already present, so the retry adds no duplicate", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    "CREATE TABLE IF NOT EXISTS seed_rows (name text PRIMARY KEY)",
  );
  expect(job).toContain("ON CONFLICT (name) DO NOTHING");
});

test("the seed Job creates the audit table the restore drill reads, with the id and label columns", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    `CREATE TABLE IF NOT EXISTS ${auditTable} (id integer PRIMARY KEY, label text NOT NULL)`,
  );
});

test("the seed Job inserts the three audit rows, and a retry adds no duplicate", () => {
  const job = seedJob(renderCanary(true));
  const values = auditRows
    .map((row) => `(${row.id}, '${row.label}')`)
    .join(", ");

  expect(job).toContain(
    `INSERT INTO ${auditTable} (id, label) VALUES ${values} ON CONFLICT (id) DO NOTHING`,
  );
});

test("the seed Job creates the append-only trigger that refuses an update or a delete of an audit row", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    `CREATE OR REPLACE TRIGGER ${auditTrigger} BEFORE UPDATE OR DELETE ON ${auditTable} FOR EACH ROW EXECUTE FUNCTION canary_audit_refuse_change()`,
  );
  expect(job).toContain("CREATE OR REPLACE FUNCTION canary_audit_refuse_change()");
});

test("the seed Job grants the reader role SELECT on the audit table, and a retry repeats the grant safely", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    `GRANT ${auditGrant.privilege} ON ${auditTable} TO ${auditGrant.grantee}`,
  );
});

test("the seed Job creates the missing reader role as NOLOGIN, so the role holds no credential", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    `SELECT 1 FROM pg_roles WHERE rolname = '${auditGrant.grantee}'`,
  );
  expect(job).toContain(`CREATE ROLE ${auditGrant.grantee} NOLOGIN`);
});

test("the seed Job grants SELECT only after the reader role exists", () => {
  const job = seedJob(renderCanary(true));
  const grant = `GRANT ${auditGrant.privilege} ON ${auditTable} TO ${auditGrant.grantee}`;

  expect(job).toContain(`CREATE ROLE ${auditGrant.grantee} NOLOGIN`);
  expect(job.indexOf(`CREATE ROLE ${auditGrant.grantee} NOLOGIN`)).toBeLessThan(
    job.indexOf(grant),
  );
});

test("when the seed cannot create the reader role, it fails with the cause and the fix", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain("EXCEPTION WHEN insufficient_privilege THEN");
  expect(job).toContain(
    `RAISE EXCEPTION 'role ${auditGrant.grantee} is missing and this seed cannot create it; create the role, then rerun the seed'`,
  );
  expect(job).not.toContain("RAISE NOTICE");
  expect(job).not.toContain("RETURN;");
});

test("the table, rows and trigger commit in their own psql run, before the role step", () => {
  const job = seedJob(renderCanary(true));
  const roleRun = job.indexOf(`"--command", "DO $$`);

  expect(job.match(/"--command", "/g)).toHaveLength(2);
  expect(roleRun).toBeGreaterThan(-1);
  expect(job.indexOf(`INSERT INTO ${auditTable} (id, label)`)).toBeLessThan(
    roleRun,
  );
  expect(
    job.indexOf(`CREATE OR REPLACE TRIGGER ${auditTrigger}`),
  ).toBeLessThan(roleRun);
});

test("the seed Job creates the audit table and its rows before the role step, so a failed role step keeps them", () => {
  const job = seedJob(renderCanary(true));

  expect(job.indexOf(`INSERT INTO ${auditTable} (id, label)`)).toBeLessThan(
    job.indexOf("DO $$"),
  );
});

test("the seed Job reads the canary database password only through a secret name and key", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    '{name: PGPASSWORD, valueFrom: {secretKeyRef: {name: "canary-db-app", key: password}}}',
  );
  expect(job).not.toMatch(/PGPASSWORD, value:/);
});

test("the seed Job runs the approved PostgreSQL 17 image", async () => {
  const job = seedJob(renderCanary(true));
  const approved = await readFile(
    join(root, "infra/catalog/approved-images.yaml"),
    "utf8",
  );
  const digest = approved.match(
    /"image": "(ghcr\.io\/cloudnative-pg\/postgresql:17\.4@sha256:[0-9a-f]{64})",\s*"name": "cnpg-postgresql-17"/,
  )?.[1];

  expect(digest).toBeDefined();
  expect(job).toContain(`image: "${digest}"`);
});
