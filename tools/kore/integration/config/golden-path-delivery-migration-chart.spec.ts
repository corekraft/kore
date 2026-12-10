import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "s",
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer: "s",
  },
});
const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};
const record = (spec: object) => ({ metadata: { name: "auth" }, spec });
const migrationSpec = { databases: [entry], migration: { command } };

let scratch: string;
let migrationValues: string;

beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "kore-migration-"));
  await mkdir(join(scratch, "templates"));
  await writeFile(
    join(scratch, "Chart.yaml"),
    "apiVersion: v2\nname: expression\nversion: 0.1.0\n",
  );
  await writeFile(
    join(scratch, "templates/result.yaml"),
    "{{- range $name, $record := .Values.records }}\n---\napiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: {{ $name }}\ndata:\n  result: {{ tpl $.Values.expression $record | quote }}\n{{- end }}\n",
  );
  migrationValues = await renderMigrationValues();
});

afterAll(async () => {
  await rm(scratch, { recursive: true, force: true });
});

async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${"c".repeat(40)}`,
    "--set-string",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.internal",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...extra,
  ]);
  return stdout;
}

const valuesLine = /^ {10}values: '(.*)'$/m;
const databasesValues =
  '{{ dict "databases" (dig "databases" (list) .spec) | toJson }}';

async function renderMigrationValues(...extra: string[]): Promise<string> {
  const rendered = await delivery(
    "--set",
    "serviceDatabases=true",
    "--set",
    "migrationHook=true",
    ...extra,
  );
  return valuesLine.exec(rendered)![1]!;
}

async function evaluate(
  records: Record<string, object>,
  expression: string = migrationValues,
): Promise<Record<string, unknown>> {
  const input = join(scratch, "input.json");
  await writeFile(input, JSON.stringify({ expression, records }));
  const { stdout } = await run("helm", [
    "template",
    "expression",
    scratch,
    "-f",
    input,
  ]);
  return Object.fromEntries(
    Object.keys(records).map((name) => {
      const quoted = new RegExp(
        `metadata:\\n  name: ${name}\\ndata:\\n  result: (".*")`,
      ).exec(stdout)![1]!;
      return [name, JSON.parse(JSON.parse(quoted) as string) as unknown];
    }),
  );
}

test("with migrationHook off the ApplicationSet passes the databases value alone, so the flag-off sync passes no migration", async () => {
  const rendered = await delivery("--set", "serviceDatabases=true");
  expect(valuesLine.exec(rendered)![1]).toBe(databasesValues);
});

test("with migrationHook on the ApplicationSet replaces the databases value with the migration value, and keeps its parameters", async () => {
  const off = await delivery("--set", "serviceDatabases=true");
  const on = await delivery(
    "--set",
    "serviceDatabases=true",
    "--set",
    "migrationHook=true",
  );
  expect(on.replace(new RegExp(`${valuesLine.source}\n`, "m"), "")).toBe(
    off.replace(new RegExp(`${valuesLine.source}\n`, "m"), ""),
  );
  expect(migrationValues).not.toBe(databasesValues);
});

test("the migration value gives a record's command, databases and both features to the workload, and names the connection and credential Secrets", async () => {
  const [withMigration] = Object.values(
    await evaluate({ "with-migration": record(migrationSpec) }),
  );
  expect(withMigration).toEqual({
    databases: [entry],
    migration: {
      enabled: true,
      command,
      connectionSecret: { name: "auth-db-connection" },
      credentialSecret: { name: "auth-db-app" },
    },
    features: { "app-delivery": true, "database-backups": true },
  });
});

test("the migration value gives only databases for a record without spec.migration, so no migration or feature reaches its workload", async () => {
  const [withoutMigration] = Object.values(
    await evaluate({ "without-migration": record({ databases: [entry] }) }),
  );
  expect(withoutMigration).toEqual({ databases: [entry] });
});

test("the workload chart given the evaluated migration values refuses the render and names migration.backup.command", async () => {
  const [values] = Object.values(
    await evaluate({ "with-migration": record(migrationSpec) }),
  );
  const workloadValues = join(scratch, "workload-values.json");
  await writeFile(
    workloadValues,
    JSON.stringify({
      service: "auth",
      frontend: { image: frontend },
      bff: { image: bff },
      ...(values as object),
    }),
  );
  const root = await findRoot();
  await expect(
    run("helm", [
      "template",
      "golden-path-workload",
      join(root, "infra/charts/golden-path-workload"),
      "-f",
      workloadValues,
    ]),
  ).rejects.toThrow("migration.backup.command");
});

test("with dynamicDdlCredential on and migrationHook off the ApplicationSet renders the same as with the value off, so the value adds nothing outside the hook", async () => {
  const off = await delivery("--set", "serviceDatabases=true");
  const on = await delivery(
    "--set",
    "serviceDatabases=true",
    "--set",
    "dynamicDdlCredential=true",
  );
  expect(on).toBe(off);
});

test("with dynamicDdlCredential on the migration value gives the workload the credential feature beside its two features, so the migration Job mounts the projected token", async () => {
  const values = await renderMigrationValues(
    "--set",
    "dynamicDdlCredential=true",
  );
  const [withMigration] = Object.values(
    await evaluate({ "with-migration": record(migrationSpec) }, values),
  );
  expect(withMigration).toEqual({
    databases: [entry],
    migration: {
      enabled: true,
      command,
      connectionSecret: { name: "auth-db-connection" },
      credentialSecret: { name: "auth-db-app" },
    },
    features: {
      "app-delivery": true,
      "database-backups": true,
      "dynamic-ddl-credential": true,
    },
  });
});

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

test("the workload chart given the dynamicDdlCredential migration values and a backup command renders the projected OpenBao token on the migration Job", async () => {
  const values = await renderMigrationValues(
    "--set",
    "dynamicDdlCredential=true",
  );
  const [evaluated] = Object.values(
    await evaluate({ "with-migration": record(migrationSpec) }, values),
  );
  if (!isObject(evaluated) || !isObject(evaluated.migration)) {
    throw new Error("the evaluated migration value names no migration object");
  }
  const workloadValues = join(scratch, "workload-with-token.json");
  await writeFile(
    workloadValues,
    JSON.stringify({
      service: "auth",
      frontend: { image: frontend },
      bff: { image: bff },
      ...evaluated,
      migration: {
        ...evaluated.migration,
        backup: { command: ["kore-backup", "--mode", "backup"] },
      },
    }),
  );
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "-f",
    workloadValues,
  ]);
  const docs = stdout.split("\n---\n");
  const named = (name: string) =>
    docs.find(
      (doc) =>
        /^kind: Job$/m.test(doc) &&
        new RegExp(`^  name: ${name}$`, "m").test(doc),
    ) ?? "";
  expect(named("auth-migrate")).toContain(
    "      volumes:\n" +
      "        - name: openbao-token\n" +
      "          projected:\n",
  );
  expect(named("auth-backup")).not.toContain("openbao-token");
});
