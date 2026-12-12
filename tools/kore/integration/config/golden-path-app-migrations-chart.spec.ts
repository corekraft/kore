import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
  },
});
const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};
const fixtures = "tools/kore/integration/config/fixtures";
const bffDigest = `sha256:${"fedcba9876543210".repeat(4)}`;
const migrationSpec = { databases: [entry], migration: { command } };
const record = (name: string, spec: object) => ({ metadata: { name }, spec });
const valuesLine = /^ {10}values: '(.*)'$/m;

let scratch: string;

beforeAll(async () => {
  scratch = await mkdtemp(join(tmpdir(), "kore-app-migrations-"));
  await mkdir(join(scratch, "templates"));
  await writeFile(
    join(scratch, "Chart.yaml"),
    "apiVersion: v2\nname: expression\nversion: 0.1.0\n",
  );
  await writeFile(
    join(scratch, "templates/result.yaml"),
    "{{- range $name, $record := .Values.records }}\n---\napiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: {{ $name }}\ndata:\n  result: {{ tpl $.Values.expression $record | quote }}\n{{- end }}\n",
  );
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
    "--set-string",
    "registryAddress=registry.kore.internal:5000",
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

const migrating = [
  "--set",
  "appDelivery=true",
  "--set",
  "serviceDatabases=true",
  "--set-json",
  'appMigrations=["auth"]',
];

async function migrationValues(...extra: string[]): Promise<string> {
  return valuesLine.exec(await delivery(...migrating, ...extra))![1]!;
}

async function evaluate(
  records: Record<string, object>,
  expression: string,
): Promise<Record<string, Record<string, unknown>>> {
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
      return [
        name,
        JSON.parse(JSON.parse(quoted) as string) as Record<string, unknown>,
      ];
    }),
  );
}

async function workload(
  release: string,
  values: Record<string, unknown>,
  ...set: string[]
): Promise<string[]> {
  const root = await findRoot();
  const input = join(scratch, "workload-values.json");
  await writeFile(
    input,
    JSON.stringify({
      service: "auth",
      frontend: {
        image: `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`,
      },
      bff: {
        image: `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`,
      },
      ...values,
    }),
  );
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    "-f",
    join(root, fixtures, release),
    "-f",
    input,
    "--set",
    "appImageGhcrPull=true",
    "--set",
    "releaseRepository=ghcr.io/corekraft/auth",
    ...set,
  ]);
  return stdout.split("\n---\n");
}

const job = (docs: string[], name: string) =>
  docs.find(
    (doc) =>
      /^kind: Job$/m.test(doc) &&
      new RegExp(`^  name: ${name}$`, "m").test(doc),
  );

test("with appMigrations absent every render of the ApplicationSet stays identical, whichever flags are on", async () => {
  const flagSets = [
    [],
    ["--set", "appDelivery=true"],
    ["--set", "appDelivery=true", "--set", "appImageGhcrPull=true"],
    ["--set", "serviceDatabases=true"],
    ["--set", "serviceDatabases=true", "--set", "migrationHook=true"],
  ];
  for (const flags of flagSets) {
    expect(await delivery(...flags, "--set-json", "appMigrations=[]")).toBe(
      await delivery(...flags),
    );
  }
});

test("with appMigrations naming a service the ApplicationSet carries one values key, so the sync never reads two", async () => {
  const rendered = await delivery(...migrating);
  expect(rendered.match(/^ {10}values:/gm)).toHaveLength(1);
});

test("a record of a listed service that has spec.migration.command gets the migration value, its databases and the app-delivery feature", async () => {
  const values = await migrationValues();
  const { auth } = await evaluate(
    { auth: record("auth", migrationSpec) },
    values,
  );
  expect(auth).toEqual({
    databases: [entry],
    migration: {
      enabled: true,
      command,
      connectionSecret: { name: "auth-db-connection" },
      credentialSecret: { name: "auth-db-app" },
    },
    features: { "app-delivery": true },
  });
});

test("a listed service whose record has no spec.migration.command gets no migration and no feature", async () => {
  const values = await migrationValues();
  const { auth } = await evaluate(
    { auth: record("auth", { databases: [entry] }) },
    values,
  );
  expect(auth).toEqual({ databases: [entry] });
});

test("a service that is not in appMigrations gets no migration, even when its record has a command", async () => {
  const values = await migrationValues();
  const { billing } = await evaluate(
    { billing: record("billing", migrationSpec) },
    values,
  );
  expect(billing).toEqual({ databases: [entry] });
});

test("with dynamicDdlCredential on the migration value also names the dynamic-ddl-credential feature", async () => {
  const values = await migrationValues("--set", "dynamicDdlCredential=true");
  const { auth } = await evaluate(
    { auth: record("auth", migrationSpec) },
    values,
  );
  expect(auth?.features).toEqual({
    "app-delivery": true,
    "dynamic-ddl-credential": true,
  });
});

test("with service-listener-sets on the migration value keeps the ingress names beside the migration", async () => {
  const values = await migrationValues(
    "--set",
    "suborgTenancy=true",
    "--set",
    "serviceRecords=true",
    "--set",
    "serviceListenerSets=true",
    "--set-string",
    "ingress.internalDomain=internal.kore.internal",
    "--set-string",
    "ingress.internalGateway.name=kore-gateway",
    "--set-string",
    "ingress.internalGateway.namespace=kore-system",
  );
  const { auth } = await evaluate(
    { auth: record("auth", { ...migrationSpec, organization: "acme" }) },
    values,
  );
  expect(Object.keys(auth!).sort()).toEqual([
    "databases",
    "features",
    "ingress",
    "migration",
  ]);
});

test("with migrationHook on the ApplicationSet keeps its own migration value, whether appMigrations is set or not", async () => {
  const hook = [
    "--set",
    "appDelivery=true",
    "--set",
    "serviceDatabases=true",
    "--set",
    "migrationHook=true",
  ];
  expect(await delivery(...hook, "--set-json", 'appMigrations=["auth"]')).toBe(
    await delivery(...hook),
  );
});

test("appMigrations without appDelivery fails the render and names appDelivery", async () => {
  await expect(
    delivery(
      "--set",
      "serviceDatabases=true",
      "--set-json",
      'appMigrations=["auth"]',
    ),
  ).rejects.toThrow(/appMigrations needs appDelivery/);
});

test("appMigrations without serviceDatabases fails the render and names serviceDatabases", async () => {
  await expect(
    delivery(
      "--set",
      "appDelivery=true",
      "--set-json",
      'appMigrations=["auth"]',
    ),
  ).rejects.toThrow(/appMigrations needs serviceDatabases/);
});

test("appMigrations with a name that is not a service name fails the schema", async () => {
  await expect(
    delivery(
      ...migrating.slice(0, 4),
      "--set-json",
      'appMigrations=["Not_A_Name"]',
    ),
  ).rejects.toThrow(/appMigrations/);
});

test("the migrate Job runs the ghcr.io digest image of the bff and the command of the record, as a Sync hook", async () => {
  const values = await migrationValues();
  const { auth } = await evaluate(
    { auth: record("auth", migrationSpec) },
    values,
  );
  const docs = await workload("service-release-frontend-and-bff.json", auth!);
  const migrate = job(docs, "auth-migrate");
  expect(migrate).toContain(`image: "ghcr.io/corekraft/auth/bff@${bffDigest}"`);
  expect(migrate).toContain(
    `command: ["node","--experimental-strip-types","src/migrate-main.ts"]`,
  );
  expect(migrate).toContain("argocd.argoproj.io/hook: Sync");
  expect(migrate).not.toContain("imagePullSecrets");
  expect(migrate).not.toContain("kotlin-bff-template");
});

test("with a service not in appMigrations the workload renders no migrate Job", async () => {
  const values = await migrationValues();
  const { billing } = await evaluate(
    { billing: record("billing", migrationSpec) },
    values,
  );
  const docs = await workload(
    "service-release-frontend-and-bff.json",
    billing!,
  );
  expect(job(docs, "auth-migrate")).toBeUndefined();
});

test("with app-image-ghcr-pull on and no bff digest in the release the migrate Job fails the render, so it never runs the template image", async () => {
  const values = await migrationValues();
  const { auth } = await evaluate(
    { auth: record("auth", migrationSpec) },
    values,
  );
  await expect(
    workload("service-release-frontend-only.json", auth!),
  ).rejects.toThrow(
    /appImageGhcrPull needs a release file with a digest for the bff/,
  );
});
