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

const confidentialClients = [
  "flags-platform-agent",
  "flags-lane-agent",
  "flags-hold-mirror",
];
const publicClient = "flags-cli";

const clientOnDeviceGrant = {
  accessType: "PUBLIC",
  serviceAccountsEnabled: "false",
  standardFlowEnabled: "false",
  directAccessGrantsEnabled: "false",
  oauth2DeviceAuthorizationGrantEnabled: "true",
};

const clientOnClientCredentials = {
  accessType: "CONFIDENTIAL",
  serviceAccountsEnabled: "true",
  standardFlowEnabled: "false",
  directAccessGrantsEnabled: "false",
  oauth2DeviceAuthorizationGrantEnabled: "false",
};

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

const enabled = ["--set", "flagServiceClients.enabled=true"];

const clientDocuments = (rendered: string): string[] =>
  rendered.split(/^---$/m).filter((part) => /^kind: Client$/m.test(part));

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

const clientIdOf = (document: string): string | undefined =>
  fieldOf(document, "clientId");

test("the default render holds none of the four flag service clients, so with the flag off nothing reaches a cluster", async () => {
  const clients = clientDocuments(await render()).map(clientIdOf);
  assert.deepEqual(clients, []);
});

test("with flagServiceClients enabled the render holds the four clients by clientId, each on its own grant", async () => {
  const documents = clientDocuments(await render(enabled));
  const byId = new Map(
    documents.map((document) => [clientIdOf(document), document]),
  );
  assert.deepEqual(
    [...byId.keys()].sort((a, b) => String(a).localeCompare(String(b))),
    [...confidentialClients, publicClient].sort((a, b) => a.localeCompare(b)),
  );
  for (const clientId of confidentialClients) {
    const document = byId.get(clientId) ?? "";
    assert.deepEqual(
      {
        accessType: fieldOf(document, "accessType"),
        serviceAccountsEnabled: fieldOf(document, "serviceAccountsEnabled"),
        standardFlowEnabled: fieldOf(document, "standardFlowEnabled"),
        directAccessGrantsEnabled: fieldOf(
          document,
          "directAccessGrantsEnabled",
        ),
        oauth2DeviceAuthorizationGrantEnabled: fieldOf(
          document,
          "oauth2DeviceAuthorizationGrantEnabled",
        ),
      },
      clientOnClientCredentials,
      `${clientId} takes the client credentials grant`,
    );
  }
  const cli = byId.get(publicClient) ?? "";
  assert.deepEqual(
    {
      accessType: fieldOf(cli, "accessType"),
      serviceAccountsEnabled: fieldOf(cli, "serviceAccountsEnabled"),
      standardFlowEnabled: fieldOf(cli, "standardFlowEnabled"),
      directAccessGrantsEnabled: fieldOf(cli, "directAccessGrantsEnabled"),
      oauth2DeviceAuthorizationGrantEnabled: fieldOf(
        cli,
        "oauth2DeviceAuthorizationGrantEnabled",
      ),
    },
    clientOnDeviceGrant,
    `${publicClient} takes the device authorization grant`,
  );
});

test("each confidential client names its secret by clientSecretSecretRef, and the render holds no secret value", async () => {
  const rendered = await render(enabled);
  for (const clientId of confidentialClients) {
    const document =
      clientDocuments(rendered).find((d) => clientIdOf(d) === clientId) ?? "";
    assert.match(
      document,
      new RegExp(
        `clientSecretSecretRef:\\n\\s+name: ${clientId}-oidc\\n\\s+key: client-secret`,
      ),
    );
  }
  assert.equal(/^\s*clientSecret:/m.test(rendered), false);
  assert.equal(/^kind: Secret$/m.test(rendered), false);
});

test("each flag service client orphans its Keycloak client on delete and is never pruned by Argo, so a revert re-adopts it", async () => {
  const documents = clientDocuments(await render(enabled));
  assert.equal(documents.length, 4);
  for (const document of documents) {
    const clientId = clientIdOf(document);
    assert.match(
      document,
      /^  deletionPolicy: Orphan$/m,
      `${clientId} keeps its Keycloak client when its Crossplane object is deleted`,
    );
    assert.match(
      document,
      /^    argocd\.argoproj\.io\/sync-options: Prune=false$/m,
      `${clientId} is never pruned by Argo`,
    );
  }
});
