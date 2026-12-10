import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const credential = "auth-db-ddl";
const connection = "auth-db-connection";
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];

async function render(...set: string[]): Promise<string[]> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));
}

const kindDocs = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));

const job = (docs: string[]) => kindDocs(docs, "Job")[0] ?? "";

const both = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];

const migrationOn = [
  "--set",
  "migration.enabled=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.command=${JSON.stringify(command)}`,
  "--set",
  `migration.credentialSecret.name=${credential}`,
  "--set",
  `migration.connectionSecret.name=${connection}`,
  "--set-json",
  'databases=[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]',
];

const dynamicDdlCredentialOn = [
  "--set",
  "features.dynamic-ddl-credential=true",
];

test("with dynamic-ddl-credential on the migration container mounts a projected ServiceAccount token read-only, for the OpenBao login", async () => {
  const docs = await render(...both, ...migrationOn, ...dynamicDdlCredentialOn);
  expect(job(docs)).toContain(
    "          volumeMounts:\n" +
      "            - name: openbao-token\n" +
      "              mountPath: /var/run/secrets/kore/openbao\n" +
      "              readOnly: true\n",
  );
  expect(job(docs)).toContain(
    "      volumes:\n" +
      "        - name: openbao-token\n" +
      "          projected:\n" +
      "            sources:\n" +
      "              - serviceAccountToken:\n" +
      "                  path: token\n",
  );
});

test("with dynamic-ddl-credential on the migration Job still mounts no default API token, so the projected token is its only one", async () => {
  const docs = await render(...both, ...migrationOn, ...dynamicDdlCredentialOn);
  expect(job(docs)).toContain("      automountServiceAccountToken: false\n");
});

test("with dynamic-ddl-credential off the migration Job mounts no projected token, so its render is main's", async () => {
  const docs = await render(...both, ...migrationOn);
  expect(job(docs)).not.toContain("projected:");
  expect(job(docs)).not.toContain("openbao-token");
});

test("with dynamic-ddl-credential on and no migration the workload renders no projected token, so the flag adds nothing outside the hook", async () => {
  const docs = await render(...both, ...dynamicDdlCredentialOn);
  expect(docs.join("\n")).not.toContain("openbao-token");
});
