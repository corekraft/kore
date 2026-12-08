import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const frontendApp = `ghcr.io/corekraft/undercurrent/frontend@sha256:${"c".repeat(64)}`;
const bffApp = `ghcr.io/corekraft/undercurrent/bff@sha256:${"d".repeat(64)}`;
const authFrontend = `ghcr.io/corekraft/auth/frontend@sha256:${"e".repeat(64)}`;
const authBff = `ghcr.io/corekraft/auth/bff@sha256:${"f".repeat(64)}`;
const revision = "c".repeat(40);
const pullSecret = "kore-registry";
const credential = "auth-db-ddl";
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];
const shadowCommand = [
  "node",
  "--experimental-strip-types",
  "src/shadow-main.ts",
];
const shadowDatabase = "auth_shadow";
const backupCommand = ["kore-backup", "--mode", "backup"];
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

async function delivery(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${revision}`,
    "--set-string",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.internal",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...set,
  ]);
  return stdout;
}

async function applicationSet(...set: string[]): Promise<string> {
  const docs = (await delivery(...set)).split("\n---\n");
  return docs.find((doc) => /^kind: ApplicationSet$/m.test(doc))!;
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error && "stderr" in error) {
      return String(error.stderr);
    }
    throw error;
  }
  return assert.fail("expected the render to fail");
}

const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const pullSecretOn = ["--set", `imagePullSecret=${pullSecret}`];
const serviceIdentityOn = ["--set", "serviceIdentity=true"];
const migrationOn = [
  "--set",
  "migration.enabled=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.command=${JSON.stringify(command)}`,
  "--set",
  `migration.credentialSecret.name=${credential}`,
  "--set-json",
  'databases=[{"name":"auth-db","version":17,"size":"1Gi","retentionPolicy":"Retain"}]',
  "--set",
  "migration.connectionSecret.name=auth-db-connection",
];
const shadowOn = [
  "--set",
  "migration.shadow.enabled=true",
  "--set",
  `migration.shadow.database=${shadowDatabase}`,
  "--set-json",
  `migration.shadow.command=${JSON.stringify(shadowCommand)}`,
];
const backupOn = [
  "--set",
  "features.database-backups=true",
  "--set",
  "features.app-delivery=true",
  "--set-json",
  `migration.backup.command=${JSON.stringify(backupCommand)}`,
];

const kindDocs = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  kindDocs(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`)) ?? "";
const podPullSecrets = (doc: string) =>
  [...doc.matchAll(/^ {6}imagePullSecrets:\n {8}- name: (.*)$/gm)].map(
    (match) => match[1],
  );

const withAppImages = (value: unknown) => [
  "--set-json",
  `appImages=${JSON.stringify(value)}`,
];
const undercurrent = {
  undercurrent: { frontend: frontendApp, bff: bffApp },
};
const pullParameter = (set: string) =>
  new RegExp(`- name: imagePullSecret\\n\\s+value: (.*)`).exec(set)?.[1];

test("with no imagePullSecret, no pod of the chart names a pull secret, so every render keeps its bytes", async () => {
  const docs = await render(
    ...workload,
    ...migrationOn,
    ...shadowOn,
    ...backupOn,
  );
  assert.equal(docs.join("\n").includes("imagePullSecrets"), false);
});

test("with a name, each Deployment's pod names it: the frontend and the bff", async () => {
  const docs = await render(...workload, ...pullSecretOn);
  assert.deepEqual(podPullSecrets(named(docs, "Deployment", "auth-frontend")), [
    pullSecret,
  ]);
  assert.deepEqual(podPullSecrets(named(docs, "Deployment", "auth-bff")), [
    pullSecret,
  ]);
});

test("with the migration on, the migrate Job's pod names the pull secret, so the migration can pull its image", async () => {
  const docs = await render(...workload, ...pullSecretOn, ...migrationOn);
  assert.deepEqual(podPullSecrets(named(docs, "Job", "auth-migrate")), [
    pullSecret,
  ]);
});

test("with the shadow on, the shadow Job's pod names the pull secret", async () => {
  const docs = await render(
    ...workload,
    ...pullSecretOn,
    ...migrationOn,
    ...shadowOn,
  );
  assert.deepEqual(podPullSecrets(named(docs, "Job", "auth-shadow")), [
    pullSecret,
  ]);
});

test("with the backup on, the backup Job's pod names the pull secret", async () => {
  const docs = await render(
    ...workload,
    ...pullSecretOn,
    ...migrationOn,
    ...backupOn,
  );
  assert.deepEqual(podPullSecrets(named(docs, "Job", "auth-backup")), [
    pullSecret,
  ]);
});

test("with a name, the five pods that run an app image each name it, and no ServiceAccount changes", async () => {
  const docs = await render(
    ...workload,
    ...pullSecretOn,
    ...serviceIdentityOn,
    ...migrationOn,
    ...shadowOn,
    ...backupOn,
  );
  assert.equal(docs.join("\n").match(/imagePullSecrets:/g)?.length, 5);
  assert.equal(
    kindDocs(docs, "ServiceAccount").some((doc) =>
      doc.includes("imagePullSecrets"),
    ),
    false,
  );
});

test("the workload schema refuses a pull secret name that is not a Secret name", async () => {
  const message = await refusal(
    render(...workload, "--set", "imagePullSecret=Not_A_Name"),
  );
  assert.match(message, /imagePullSecret.*does not match pattern/);
});

test("a Service in appImages gets the pull secret name, chosen by a Go template condition on its name, and any other Service an empty value", async () => {
  const set = await applicationSet(
    ...withAppImages(undercurrent),
    "--set-string",
    `appImagePullSecret=${pullSecret}`,
  );
  assert.equal(
    pullParameter(set),
    `"{{ if eq .metadata.name \\"undercurrent\\" }}${pullSecret}{{ else }}{{ end }}"`,
  );
});

test("two Services in appImages each get the pull secret name through their own condition, and any other Service an empty value", async () => {
  const set = await applicationSet(
    ...withAppImages({
      ...undercurrent,
      auth: { frontend: authFrontend, bff: authBff },
    }),
    "--set-string",
    `appImagePullSecret=${pullSecret}`,
  );
  assert.equal(
    pullParameter(set),
    `"{{ if eq .metadata.name \\"undercurrent\\" }}${pullSecret}{{ else }}{{ if eq .metadata.name \\"auth\\" }}${pullSecret}{{ else }}{{ end }}{{ end }}"`,
  );
});

test("with no appImages, the delivery renders byte-identical to its render without the pull secret, so the value changes nothing", async () => {
  assert.equal(
    await delivery("--set-string", `appImagePullSecret=${pullSecret}`),
    await delivery(),
  );
});

test("with appImages and no appImagePullSecret, no Application names a pull secret", async () => {
  const set = await applicationSet(...withAppImages(undercurrent));
  assert.equal(set.includes("imagePullSecret"), false);
});

test("the delivery schema refuses an appImagePullSecret that is not a Secret name", async () => {
  const message = await refusal(
    delivery("--set-string", "appImagePullSecret=Not_A_Name"),
  );
  assert.match(message, /appImagePullSecret.*does not match pattern/);
});
