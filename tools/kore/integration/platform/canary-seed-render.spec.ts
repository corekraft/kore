import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const chart = join(root, "infra/charts/platform-canary");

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

function seedJob(rendered: string): string {
  const job = rendered
    .split(/^---$/m)
    .find((document) => /^kind: Job$/m.test(document));
  expect(job, "the platform-canary chart renders one Job").toBeDefined();
  return job!;
}

test("the seed Job inserts exactly the rows alpha, bravo and charlie into the canary database", () => {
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

test("the seed Job reads the canary database password only through a secret name and key", () => {
  const job = seedJob(renderCanary(true));

  expect(job).toContain(
    '{name: PGPASSWORD, valueFrom: {secretKeyRef: {name: "canary-db-app", key: password}}}',
  );
  expect(job).not.toMatch(/PGPASSWORD, value:/);
});

test("the seed Job runs the approved PostgreSQL 17 image, the major version of the canary database", async () => {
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
