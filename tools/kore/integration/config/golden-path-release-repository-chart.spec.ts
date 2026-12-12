import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const repository = "ghcr.io/corekraft/undercurrent";
const portRepository = "10.96.0.50:5000/corekraft/undercurrent";
const frontend = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;
const bffDigest = `sha256:${"c".repeat(64)}`;
const releasedBff = `${repository}/bff@${bffDigest}`;
const releasedPortBff = `${portRepository}/bff@${bffDigest}`;
const credential = "auth-db-ddl";
const connection = "auth-db-connection";
const command = ["node", "--experimental-strip-types", "src/migrate-main.ts"];
const shadowCommand = [
  "node",
  "--experimental-strip-types",
  "src/shadow-main.ts",
];
const backupCommand = ["kore-backup", "--mode", "backup"];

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

async function refusal(...set: string[]): Promise<string> {
  try {
    await render(...set);
  } catch (error) {
    if (
      error instanceof Error &&
      "stderr" in error &&
      typeof error.stderr === "string"
    ) {
      return error.stderr;
    }
    throw error;
  }
  throw new Error("the render was accepted, so it did not refuse");
}

const service = ["--set", "service=auth"];
const both = [
  ...service,
  "--set",
  `frontend.image=${frontend}`,
  "--set",
  `bff.image=${bff}`,
];
const releasedBffSet = [
  "--set",
  `spec.components.bff.digest=${bffDigest}`,
  "--set",
  `spec.components.bff.attestation=ghcr.io/corekraft/kore/auth-attestation@${bffDigest}`,
];
const repositorySet = ["--set", `releaseRepository=${repository}`];
const imageDigestEnv = ["--set", "imageDigestEnv=true"];
const imageLockOnly = ["--set", "imageLockOnly=true"];
const signin = [
  "--set",
  "ingress.host=auth.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  "signin.enabled=true",
  "--set",
  "signin.issuerUri=https://keycloak.kore.internal/realms/platform",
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
const shadowOn = [
  "--set",
  "migration.shadow.enabled=true",
  "--set",
  "migration.shadow.database=auth_shadow",
  "--set-json",
  `migration.shadow.command=${JSON.stringify(shadowCommand)}`,
];
const backupOn = [
  "--set",
  "features.database-backups=true",
  "--set-json",
  `migration.backup.command=${JSON.stringify(backupCommand)}`,
];

const kindDocs = (docs: string[], kind: string) =>
  docs.filter((doc) => new RegExp(`^kind: ${kind}$`, "m").test(doc));
const named = (docs: string[], kind: string, name: string) =>
  kindDocs(docs, kind).find((doc) => doc.includes(`\n  name: ${name}\n`)) ?? "";

test("gives a released bff the release repository and its digest", async () => {
  const docs = await render(...both, ...releasedBffSet, ...repositorySet);
  expect(named(docs, "Deployment", "auth-bff")).toContain(
    `image: "${releasedBff}"`,
  );
});

test("keeps the template image of a frontend with no released digest", async () => {
  const docs = await render(...both, ...releasedBffSet, ...repositorySet);
  const frontendDeployment = named(docs, "Deployment", "auth-frontend");
  expect(frontendDeployment).toContain(`image: "${frontend}"`);
  expect(frontendDeployment).not.toContain(repository);
});

test("gives the sign-in init container the bff image", async () => {
  const docs = await render(
    ...both,
    ...releasedBffSet,
    ...repositorySet,
    ...signin,
  );
  expect(named(docs, "Deployment", "auth-bff")).toContain(
    `initContainers:\n        - name: truststore\n          image: "${releasedBff}"\n`,
  );
});

test("gives each migration Job the bff image", async () => {
  const docs = await render(
    ...both,
    ...releasedBffSet,
    ...repositorySet,
    ...migrationOn,
    ...shadowOn,
    ...backupOn,
  );
  for (const name of ["auth-migrate", "auth-shadow", "auth-backup"]) {
    expect(named(docs, "Job", name)).toContain(`image: "${releasedBff}"`);
  }
});

test("keeps KORE_IMAGE_DIGEST equal to the digest of the running image", async () => {
  const docs = await render(
    ...both,
    ...releasedBffSet,
    ...repositorySet,
    ...imageDigestEnv,
  );
  const bffDeployment = named(docs, "Deployment", "auth-bff");
  expect(bffDeployment).toContain(`image: "${releasedBff}"`);
  expect(bffDeployment).toContain(
    `- name: KORE_IMAGE_DIGEST\n              value: "${bffDigest}"`,
  );
});

test("ignores releaseRepository while imageLockOnly is on", async () => {
  const withoutRepository = await render(
    ...both,
    ...releasedBffSet,
    ...imageLockOnly,
  );
  const withRepository = await render(
    ...both,
    ...releasedBffSet,
    ...repositorySet,
    ...imageLockOnly,
  );
  expect(withRepository.join("\n---\n")).toBe(
    withoutRepository.join("\n---\n"),
  );
});

test("accepts a registry address with a port", async () => {
  const docs = await render(
    ...both,
    ...releasedBffSet,
    "--set",
    `releaseRepository=${portRepository}`,
  );
  expect(named(docs, "Deployment", "auth-bff")).toContain(
    `image: "${releasedPortBff}"`,
  );
});

test("refuses a release repository with a tag or a digest", async () => {
  for (const value of ["x/y:v1", `x/y@${bffDigest}`]) {
    const message = await refusal(
      ...both,
      "--set",
      `releaseRepository=${value}`,
    );
    expect(message).toContain("releaseRepository");
    expect(message).toMatch(/pattern/i);
  }
});
