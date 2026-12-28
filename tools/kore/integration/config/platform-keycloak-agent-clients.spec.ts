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

test("each Client keeps the orphan rule and is never pruned by a sync", async () => {
  for (const document of await twoClientDocuments()) {
    assert.equal(
      fieldOf(document, "managementPolicies"),
      '["Observe", "Create", "Update", "LateInitialize"]',
    );
    assert.match(document, /argocd\.argoproj\.io\/sync-options: Prune=false/);
  }
});

test("each Client without an audience sets standard token exchange on through the typed field, and takes the client credentials grant only", async () => {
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

const documentsOf = (rendered: string, kind: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));

const withAudience = {
  enabled: true,
  clients: [
    {
      ...twoRoles.clients[0],
      audience: "agent-runtime",
      suborg: "factory",
    },
  ],
};

test("gives an agent client with the audience an audience mapper and the suborg claim", async () => {
  const rendered = await renderWith(withAudience);

  const audience = documentsOf(rendered, "AudienceProtocolMapper");
  assert.equal(audience.length, 1);
  assert.match(
    audience[0]!,
    /apiVersion: openidgroup\.keycloak\.m\.crossplane\.io\/v1alpha1/,
  );
  assert.match(audience[0]!, /includedCustomAudience: "agent-runtime"/);
  assert.match(audience[0]!, /clientIdRef:\n\s+name: agent-nonprod-billing/);
  assert.match(audience[0]!, /addToAccessToken: true/);
  assert.match(audience[0]!, /addToIdToken: false/);

  const suborg = documentsOf(rendered, "HardcodedClaimProtocolMapper");
  assert.equal(suborg.length, 1);
  assert.match(suborg[0]!, /claimName: kore_suborg/);
  assert.match(suborg[0]!, /claimValue: "factory"/);
  assert.match(suborg[0]!, /clientIdRef:\n\s+name: agent-nonprod-billing/);
  assert.match(suborg[0]!, /addToAccessToken: true/);
  assert.match(suborg[0]!, /addToIdToken: false/);
  assert.match(suborg[0]!, /addToUserinfo: false/);

  const [client] = clientDocuments(rendered);
  assert.equal(fieldOf(client!, "fullScopeAllowed"), "false");
  assert.equal(fieldOf(client!, "accessTokenLifespan"), '"300"');
});

test("gives a client without the audience no mapper", async () => {
  const rendered = await renderWith(twoRoles);
  assert.deepEqual(documentsOf(rendered, "AudienceProtocolMapper"), []);
  assert.deepEqual(documentsOf(rendered, "HardcodedClaimProtocolMapper"), []);
});

test("each mapper of an agent client with the audience keeps the orphan rule and is never pruned by a sync", async () => {
  const rendered = await renderWith(withAudience);
  for (const kind of [
    "AudienceProtocolMapper",
    "HardcodedClaimProtocolMapper",
  ]) {
    const [mapper] = documentsOf(rendered, kind);
    assert.equal(
      fieldOf(mapper!, "managementPolicies"),
      '["Observe", "Create", "Update", "LateInitialize"]',
      `the ${kind} keeps the orphan rule`,
    );
    assert.match(mapper!, /argocd\.argoproj\.io\/sync-options: Prune=false/);
  }
});

test("fails the render for a client with the audience and no suborg, and names the client", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...withAudience.clients[0], suborg: undefined }],
    }),
    /The agent client "agent-nonprod-billing" names the audience "agent-runtime" but no suborg/,
  );
});

test("fails the render for a suborg on a client with no audience, and names the suborg", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...twoRoles.clients[0], suborg: "factory" }],
    }),
    /The agent client "agent-nonprod-billing" names the suborg "factory" but no audience/,
  );
});

test("fails the render for an audience other than agent-runtime, and names the audience", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...withAudience.clients[0], audience: "account" }],
    }),
    /The agent client "agent-nonprod-billing" names the audience "account", which the chart does not map/,
  );
});

test("an agent client with the audience has token exchange off", async () => {
  const [client] = clientDocuments(await renderWith(withAudience));
  assert.equal(fieldOf(client!, "standardTokenExchangeEnabled"), "false");
});

test("a disabled agent client renders enabled false", async () => {
  const [client] = clientDocuments(
    await renderWith({
      enabled: true,
      clients: [{ ...twoRoles.clients[0], disabled: true }],
    }),
  );
  assert.equal(fieldOf(client!, "enabled"), "false");
});

test("a client without disabled renders enabled true", async () => {
  const [client] = await twoClientDocuments();
  assert.equal(fieldOf(client!, "enabled"), "true");
});

test("each agent client reads its client secret through an ExternalSecret from the keycloak-secrets store, and the render holds no secret value", async () => {
  const rendered = await renderWith(twoRoles);
  const externalSecrets = documentsOf(rendered, "ExternalSecret");
  assert.equal(externalSecrets.length, 2);
  for (const document of externalSecrets) {
    const secretName = objectNameOf(document);
    const clientName = secretName?.replace(/-oidc$/, "");
    assert.match(document, /apiVersion: external-secrets\.io\/v1/);
    assert.match(document, /kind: SecretStore\n\s+name: keycloak-secrets/);
    assert.match(document, new RegExp(`target:\\n\\s+name: ${secretName}\\n`));
    assert.match(document, /creationPolicy: Owner/);
    assert.match(document, /deletionPolicy: Delete/);
    assert.match(document, /refreshInterval: 1m/);
    assert.match(document, /secretKey: client-secret/);
    assert.match(
      document,
      new RegExp(
        `key: "keycloak/agent-clients/${clientName}"\\n\\s+property: value`,
      ),
    );
  }
  assert.doesNotMatch(rendered, /^\s+client-secret: /m);
});

test("with agentClients off the render holds no ExternalSecret", async () => {
  assert.deepEqual(documentsOf(await render(), "ExternalSecret"), []);
});
