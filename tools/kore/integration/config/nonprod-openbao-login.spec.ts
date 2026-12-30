import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const serverValues = "infra/environments/nonprod/values/openbao-server-config.yaml";
const loginValues = "infra/environments/nonprod/values/openbao-operator-login.yaml";

const nonprodStackNames = [
  "kore-suborgs",
  "kore-credential-provider",
  "kore-openbao-snapshot",
  "secrets-api-canary",
  "secrets-api-factory",
  "secrets-api-workers-canary",
  "secrets-api-workers-factory",
  "secrets-api-keycloak",
  "secrets-api-lanes--nonprod",
];

const localOnlyNames = [
  "secrets-api-proof",
  "secrets-api-acme",
  "secrets-api-proof-reader",
  "secrets-api-workers-acme",
  "secrets-api-workers-proof",
];

type RaftValues = { server: { ha: { raft: { config: string } } } };

async function readConfig(path: string): Promise<string> {
  const text = await readFile(join(await findRoot(), path), "utf8");
  return (JSON.parse(text) as RaftValues).server.ha.raft.config;
}

function policyPaths(config: string): string[] {
  return [...config.matchAll(/path \\"([^\\"]*)\\"/g)].map(
    (match) => match[1] ?? "",
  );
}

function withoutBootstrapBlocks(config: string): string {
  return config
    .replace(/\ninitialize "bootstrap-[^"]+" \{[\s\S]*?\n\}\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

test("the nonprod bootstrap login names the nonprod stacks and no local-only suborg", async () => {
  const paths = policyPaths(await readConfig(loginValues));
  for (const name of nonprodStackNames) {
    assert.ok(paths.includes(`sys/policies/acl/${name}`), name);
    assert.ok(paths.includes(`auth/kubernetes/role/${name}`), name);
  }
  for (const name of localOnlyNames) {
    assert.ok(!paths.includes(`sys/policies/acl/${name}`), name);
  }
});

test("the nonprod bootstrap login names the cluster kore-nonprod", async () => {
  assert.match(
    await readConfig(loginValues),
    /cluster_name = "kore-nonprod"/,
  );
});

test("the nonprod bootstrap login is one ServiceAccount with its own audience and a 15-minute token", async () => {
  const config = await readConfig(loginValues);
  assert.match(config, /bound_service_account_names = \["openbao-bootstrap"\]/);
  assert.match(config, /bound_service_account_namespaces = \["openbao"\]/);
  assert.match(config, /audience = "openbao-bootstrap"/);
  assert.match(config, /token_ttl = 900/);
  assert.match(config, /ttl = "8h"/);
});

test("the nonprod bootstrap login names its audit device file, with no description", async () => {
  const config = await readConfig(loginValues);
  assert.match(config, /audit "file" "file" \{\n  options \{/);
  assert.doesNotMatch(config, /audit "file" "to-file"/);
  assert.doesNotMatch(config, /Write audit information to the nonprod audit file/);
});

test("the nonprod server config names kore-nonprod and keeps its audit device in the server stanza", async () => {
  const config = await readConfig(serverValues);
  assert.match(config, /cluster_name = "kore-nonprod"/);
  assert.match(config, /audit "file" "file"/);
  assert.doesNotMatch(config, /initialize "audit"/);
});

test("the nonprod bootstrap login differs from the nonprod server config by its bootstrap blocks only", async () => {
  assert.equal(
    withoutBootstrapBlocks(await readConfig(loginValues)),
    withoutBootstrapBlocks(await readConfig(serverValues)),
  );
});
