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

const clientDocuments = (rendered: string): string[] =>
  rendered.split(/^---$/m).filter((part) => /^kind: Client$/m.test(part));

test("the default render holds no agent client, so with agentClients off nothing reaches a cluster", async () => {
  assert.deepEqual(clientDocuments(await render()), []);
});

test("the schema refuses an unknown key under agentClients, so a misspelled key fails the render", async () => {
  await assert.rejects(
    render([
      "--set-json",
      'agentClients={"enabled":false,"clients":[],"unknown":true}',
    ]),
    /at '\/agentClients': additional properties 'unknown' not allowed/,
  );
});

const twoRoles = {
  enabled: true,
  clients: [
    {
      name: "agent-nonprod-billing",
      clientId: "spiffe://kore.test/ns/agents--nonprod/sa/billing",
      credential: "client-secret",
      displayName: "Billing agent",
    },
    {
      name: "agent-nonprod-reports",
      clientId: "spiffe://kore.test/ns/agents--nonprod/sa/reports",
      credential: "client-secret",
      displayName: "Reports agent",
    },
  ],
};

const renderWith = (agentClients: object): Promise<string> =>
  render(["--set-json", `agentClients=${JSON.stringify(agentClients)}`]);

async function twoClientDocuments(): Promise<string[]> {
  const documents = clientDocuments(await renderWith(twoRoles));
  assert.equal(documents.length, 2, "the two test roles render two Clients");
  return documents;
}

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

const objectNameOf = (document: string): string | undefined =>
  new RegExp(`^  name: (.+)$`, "m").exec(document)?.[1]?.trim();

test("with agentClients enabled and two test roles the render holds one Client for each role, by clientId as its SPIFFE id", async () => {
  const documents = clientDocuments(await renderWith(twoRoles));
  assert.deepEqual(
    documents
      .map((document) => fieldOf(document, "clientId"))
      .sort((a, b) => String(a).localeCompare(String(b))),
    [
      "spiffe://kore.test/ns/agents--nonprod/sa/billing",
      "spiffe://kore.test/ns/agents--nonprod/sa/reports",
    ],
  );
});

test("each Client takes its object name from the DNS label of its item, never from the SPIFFE id", async () => {
  const documents = await twoClientDocuments();
  assert.deepEqual(
    documents
      .map(objectNameOf)
      .sort((a, b) => String(a).localeCompare(String(b))),
    ["agent-nonprod-billing", "agent-nonprod-reports"],
  );
});

test("each Client orphans on delete and is never pruned by a sync", async () => {
  for (const document of await twoClientDocuments()) {
    assert.equal(fieldOf(document, "deletionPolicy"), "Orphan");
    assert.match(document, /argocd\.argoproj\.io\/sync-options: Prune=false/);
  }
});

test("each Client sets standard token exchange on through the typed field, and takes the client credentials grant only", async () => {
  for (const document of await twoClientDocuments()) {
    assert.deepEqual(
      {
        accessType: fieldOf(document, "accessType"),
        serviceAccountsEnabled: fieldOf(document, "serviceAccountsEnabled"),
        standardFlowEnabled: fieldOf(document, "standardFlowEnabled"),
        implicitFlowEnabled: fieldOf(document, "implicitFlowEnabled"),
        directAccessGrantsEnabled: fieldOf(
          document,
          "directAccessGrantsEnabled",
        ),
        oauth2DeviceAuthorizationGrantEnabled: fieldOf(
          document,
          "oauth2DeviceAuthorizationGrantEnabled",
        ),
        standardTokenExchangeEnabled: fieldOf(
          document,
          "standardTokenExchangeEnabled",
        ),
      },
      {
        accessType: "CONFIDENTIAL",
        serviceAccountsEnabled: "true",
        standardFlowEnabled: "false",
        implicitFlowEnabled: "false",
        directAccessGrantsEnabled: "false",
        oauth2DeviceAuthorizationGrantEnabled: "false",
        standardTokenExchangeEnabled: "true",
      },
    );
  }
});

test("each Client reads its secret by reference to the object name plus -oidc, and the render holds no secret value", async () => {
  const rendered = await renderWith(twoRoles);
  const documents = await twoClientDocuments();
  for (const document of documents) {
    const name = objectNameOf(document);
    assert.match(
      document,
      new RegExp(`name: ${name}-oidc\\n\\s+key: client-secret`),
    );
  }
  assert.doesNotMatch(rendered, /^\s+clientSecret:/m);
});

test("a role whose object name is not a DNS label fails the render and names the client", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...twoRoles.clients[0], name: "Agent_Billing" }],
    }),
    /The agent client "Agent_Billing" is not a DNS label/,
  );
});

test("a credential mode other than client-secret fails the render and names the mode", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...twoRoles.clients[0], credential: "federated-jwt" }],
    }),
    /The agent client "agent-nonprod-billing" asks for the credential mode "federated-jwt"/,
  );
});
