import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const fixtures = "tools/kore/integration/config/fixtures";

export const command = [
  "node",
  "--experimental-strip-types",
  "src/migrate-main.ts",
];
export const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};
export const bffDigest = `sha256:${"fedcba9876543210".repeat(4)}`;
export const migrationSpec = { databases: [entry], migration: { command } };
export const record = (name: string, spec: object) => ({
  metadata: { name },
  spec,
});
export const migrating = [
  "--set",
  "appDelivery=true",
  "--set",
  "appImageGhcrPull=true",
  "--set",
  "serviceDatabases=true",
  "--set-json",
  'appMigrations=["auth"]',
];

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
const valuesLine = /^ {10}values: '(.*)'$/m;

let scratch = "";

export function useScratchChart(): void {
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
}

export async function delivery(...extra: string[]): Promise<string> {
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

export async function migrationValues(...extra: string[]): Promise<string> {
  const rendered = await delivery(...migrating, ...extra);
  const line = valuesLine.exec(rendered);
  if (line?.[1] === undefined) {
    throw new Error("the ApplicationSet render carries no values line");
  }
  return line[1];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function evaluateOne(
  name: string,
  spec: object,
  expression: string,
): Promise<Record<string, unknown>> {
  const input = join(scratch, "input.json");
  await writeFile(
    input,
    JSON.stringify({ expression, records: { [name]: record(name, spec) } }),
  );
  const { stdout } = await run("helm", [
    "template",
    "expression",
    scratch,
    "-f",
    input,
  ]);
  const quoted = /data:\n  result: (".*")/.exec(stdout)?.[1];
  const json: unknown = quoted === undefined ? undefined : JSON.parse(quoted);
  const parsed: unknown = typeof json === "string" ? JSON.parse(json) : json;
  if (!isRecord(parsed)) {
    throw new Error(`the expression gave no values object for ${name}`);
  }
  return parsed;
}

export async function workload(
  release: string,
  values: Record<string, unknown>,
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
  ]);
  return stdout.split("\n---\n");
}

export const job = (docs: string[], name: string) =>
  docs.find(
    (doc) =>
      /^kind: Job$/m.test(doc) &&
      new RegExp(`^  name: ${name}$`, "m").test(doc),
  );
