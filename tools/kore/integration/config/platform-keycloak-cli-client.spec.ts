import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

async function render(set: string[] = []): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

const enabled = ["--set", "cliClient.enabled=true"];

const clientDocuments = (rendered: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => /^kind: Client$/m.test(part) && !/^  name: kore-lanes-person$/m.test(part));

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

const objectNameOf = (document: string): string | undefined =>
  new RegExp(`^  name: (.+)$`, "m").exec(document)?.[1]?.trim();

async function cliClientDocument(): Promise<string> {
  const documents = clientDocuments(await render(enabled));
  assert.equal(documents.length, 1, "the enabled chart renders one Client");
  return documents[0] ?? "";
}

test("the default render holds no kore-cli client, so with cliClient off nothing reaches a cluster", async () => {
  assert.deepEqual(clientDocuments(await render()), []);
});

test("the schema refuses an unknown key under cliClient, so a misspelled key fails the render", async () => {
  await assert.rejects(
    render([
      "--set-json",
      'cliClient={"enabled":true,"clientId":"kore-cli","unknown":true}',
    ]),
    /at '\/cliClient': additional properties 'unknown' not allowed/,
  );
});

test("a clientId that is not a DNS label fails the render and names the value, so Kubernetes never sees an invalid object name", async () => {
  await assert.rejects(
    render(["--set-json", 'cliClient={"enabled":true,"clientId":"Kore_CLI"}']),
    /The Kore CLI client "Kore_CLI" is not a DNS label/,
  );
});

test("with cliClient enabled the render holds one Client named kore-cli in the platform realm, with the client id kore-cli", async () => {
  const document = await cliClientDocument();
  assert.equal(objectNameOf(document), "kore-cli");
  assert.equal(fieldOf(document, "realmId"), "platform");
  assert.equal(fieldOf(document, "clientId"), "kore-cli");
});

test("the kore-cli Client is public and takes the device authorization grant only", async () => {
  const document = await cliClientDocument();
  assert.deepEqual(
    {
      accessType: fieldOf(document, "accessType"),
      oauth2DeviceAuthorizationGrantEnabled: fieldOf(
        document,
        "oauth2DeviceAuthorizationGrantEnabled",
      ),
      standardFlowEnabled: fieldOf(document, "standardFlowEnabled"),
      implicitFlowEnabled: fieldOf(document, "implicitFlowEnabled"),
      directAccessGrantsEnabled: fieldOf(document, "directAccessGrantsEnabled"),
      serviceAccountsEnabled: fieldOf(document, "serviceAccountsEnabled"),
      standardTokenExchangeEnabled: fieldOf(
        document,
        "standardTokenExchangeEnabled",
      ),
    },
    {
      accessType: "PUBLIC",
      oauth2DeviceAuthorizationGrantEnabled: "true",
      standardFlowEnabled: "false",
      implicitFlowEnabled: "false",
      directAccessGrantsEnabled: "false",
      serviceAccountsEnabled: "false",
      standardTokenExchangeEnabled: "false",
    },
  );
});

test("the kore-cli Client holds no secret, no redirect URI, no web origin and no token lifetime, so the realm lifetime applies", async () => {
  const rendered = await render(enabled);
  const document = await cliClientDocument();
  for (const field of [
    "clientSecretSecretRef",
    "redirectUris",
    "validRedirectUris",
    "webOrigins",
    "accessTokenLifespan",
  ]) {
    assert.equal(
      new RegExp(`^[ \\t]+${field}:`, "m").test(document),
      false,
      `the kore-cli Client does not set ${field}`,
    );
  }
  assert.equal(/^\s*clientSecret:/m.test(rendered), false);
});

test("the kore-cli Client keeps the orphan rule and is never pruned by a sync, like the agent clients", async () => {
  const document = await cliClientDocument();
  assert.equal(
    fieldOf(document, "managementPolicies"),
    '["Observe", "Create", "Update", "LateInitialize"]',
  );
  assert.match(document, /argocd\.argoproj\.io\/sync-options: Prune=false/);
  assert.match(document, /kind: ClusterProviderConfig\n\s+name: keycloak/);
});
