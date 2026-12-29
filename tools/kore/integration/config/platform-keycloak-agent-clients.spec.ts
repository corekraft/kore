import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse } from "yaml";
import { test } from "vitest";
import {
  componentValues,
  featureHelmArgs,
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

const flagOn = ["--set", "features.lanes-token-scopes=true"];

async function render(set: string[] = []): Promise<string> {
  return renderOverlay("local", join(await findRoot(), "infra/charts/platform-keycloak"), set);
}

const clientDocuments = (rendered: string): string[] =>
  rendered.split(/^---$/m).filter((part) => /^kind: Client$/m.test(part));

test("with agentClients off the render holds no agent client, so nothing reaches a cluster", async () => {
  assert.deepEqual(clientDocuments(await render(["--set", "agentClients.enabled=false"])), []);
});

test("with lanes-token-scopes on, the local render holds the two test clients of the Lanes audience, by clientId as their SPIFFE ids", async () => {
  assert.deepEqual(
    clientDocuments(await render(flagOn)).map((document) => fieldOf(document, "clientId")).sort(),
    [
      "spiffe://cluster.local/ns/keycloak/sa/test-lanes-envoy",
      "spiffe://cluster.local/ns/keycloak/sa/test-lanes-session",
    ],
  );
});

test("with lanes-token-scopes on, the local render holds one Kubernetes identity provider for the test clients", async () => {
  assert.deepEqual(
    documentsOf(await render(flagOn), "KubernetesIdentityProvider").map((document) => objectNameOf(document)),
    ["lanes-service-kubernetes"],
  );
});

test("with lanes-token-scopes off, the local render holds no test client and no identity provider for it", async () => {
  const rendered = await render();
  assert.deepEqual(clientDocuments(rendered), []);
  assert.deepEqual(documentsOf(rendered, "KubernetesIdentityProvider"), []);
  assert.doesNotMatch(rendered, /test-lanes-/);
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

const renderWithTestClients = (agentClients: object): Promise<string> =>
  render([...flagOn, "--set-json", `agentClients=${JSON.stringify(agentClients)}`]);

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

test("a device-code credential fails the render and names the client and the mode", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...twoRoles.clients[0], credential: "device-code" }],
    }),
    /The agent client "agent-nonprod-billing" asks for the credential mode "device-code"/,
  );
});

test("federated-jwt on a client whose name lacks the test- prefix fails the render and names the client", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...twoRoles.clients[0], credential: "federated-jwt" }],
    }),
    /The agent client "agent-nonprod-billing" asks for the credential mode "federated-jwt", which only a test client takes/,
  );
});

const federatedClient = {
  name: "test-lanes-session",
  clientId: "spiffe://cluster.local/ns/keycloak/sa/test-lanes-session",
  credential: "federated-jwt",
  displayName: "Test client for a Lanes session",
  audience: "lanes",
  suborg: "factory",
  product: "lanes",
  scopes: ["read", "make-claim", "read-lane-record", "write-lane-record"],
};

const withFederated = { enabled: true, clients: [federatedClient] };

test("a test client that takes client-secret fails the render and names the client, because a test client takes only federated-jwt", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...federatedClient, credential: "client-secret" }],
    }),
    /The test client "test-lanes-session" takes the credential mode "client-secret", but a test client takes only the credential mode "federated-jwt"/,
  );
});

test("a federated-jwt test client without the audience lanes fails the render and names the client", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...federatedClient, audience: "agent-runtime", scopes: undefined }],
    }),
    /The test client "test-lanes-session" takes the credential mode federated-jwt, which needs the audience lanes/,
  );
});

test("a federated-jwt test client without a product fails the render and names the client", async () => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...federatedClient, product: undefined }],
    }),
    /The test client "test-lanes-session" takes the credential mode federated-jwt, which needs one product/,
  );
});

test.each([
  ["another ServiceAccount of the namespace", "spiffe://cluster.local/ns/keycloak/sa/test-lanes-envoy"],
  ["the same name in another namespace", "spiffe://cluster.local/ns/agents--local/sa/test-lanes-session"],
  ["a wildcard for the ServiceAccount", "spiffe://cluster.local/ns/keycloak/sa/*"],
])("a federated-jwt test client whose clientId names %s fails the render and names the client", async (_label, clientId) => {
  await assert.rejects(
    renderWith({
      enabled: true,
      clients: [{ ...federatedClient, clientId }],
    }),
    /The test client "test-lanes-session" takes the credential mode federated-jwt, so its clientId must be the SPIFFE id of its own ServiceAccount/,
  );
});

test.each([
  ["off", [] as string[]],
  ["on", flagOn],
])("with lanes-token-scopes %s, a test client fails the render while allowTestClients is false, and names the value", async (_label, flag) => {
  await assert.rejects(
    render([...flag, "--set", "allowTestClients=false", "--set-json", `agentClients=${JSON.stringify(withFederated)}`]),
    /The test client "test-lanes-session" renders only where allowTestClients is true, which only the local overlay sets/,
  );
});

test("with lanes-token-scopes off, a test client renders none of its objects in local, so nothing reaches a cluster", async () => {
  const rendered = await renderWith(withFederated);
  assert.deepEqual(
    Object.fromEntries(
      ["Client", "ServiceAccount", "ClientDefaultScopes", "ClientOptionalScopes", "AudienceProtocolMapper", "HardcodedClaimProtocolMapper", "KubernetesIdentityProvider", "ExternalSecret"].map(
        (kind) => [kind, documentsOf(rendered, kind).length],
      ),
    ),
    { Client: 0, ServiceAccount: 0, ClientDefaultScopes: 0, ClientOptionalScopes: 0, AudienceProtocolMapper: 0, HardcodedClaimProtocolMapper: 0, KubernetesIdentityProvider: 0, ExternalSecret: 0 },
  );
  assert.doesNotMatch(rendered, /test-lanes-session/);
});

const otherOverlays = ["nonprod", "vps", "managed-example", "prod"];

const chartPath = async (): Promise<string> =>
  join(await findRoot(), "infra/charts/platform-keycloak");

const platformKeycloakValues = async (overlay: string): Promise<{ file: string; values: Record<string, unknown> }[]> => {
  const repository = await loadRepository(overlay);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  return Promise.all(
    componentValues(repository, component).map(async (file) => ({
      file,
      values: (parse(await readFile(join(repository.root, file), "utf8")) ?? {}) as Record<string, unknown>,
    })),
  );
};

test("only the local overlay sets allowTestClients, and no other overlay names a client that starts with test-", async () => {
  const root = await findRoot();
  const overlays = readdirSync(join(root, "infra/environments"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, "infra/environments", entry.name, "environment.yaml")))
    .map((entry) => entry.name);
  assert.ok(overlays.length > 1, "the overlays on disk are read");
  const read = new Map<string, Awaited<ReturnType<typeof platformKeycloakValues>>>();
  for (const overlay of overlays) {
    read.set(overlay, await platformKeycloakValues(overlay));
  }
  const setters = overlays.filter((overlay) =>
    read.get(overlay)!.some(({ values }) => "allowTestClients" in values),
  );
  assert.deepEqual(setters, ["local"], "only the local overlay sets allowTestClients");
  assert.ok(
    read.get("local")!.some(({ values }) => values.allowTestClients === true),
    "the local overlay sets allowTestClients to true",
  );
  const testClients = overlays
    .filter((overlay) => overlay !== "local")
    .flatMap((overlay) =>
      read.get(overlay)!.flatMap(({ values }) => {
        const clients = (values.agentClients as { clients?: { name: string }[] } | undefined)?.clients ?? [];
        return clients.map((client) => client.name).filter((name) => name.startsWith("test-")).map((name) => `${overlay}: ${name}`);
      }),
    );
  assert.deepEqual(testClients, [], "no overlay other than local names a test client");
});

async function renderOverlay(
  name: string,
  chart: string,
  sets: string[] = [],
): Promise<string> {
  const repository = await loadRepository(name);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(repository.root, file),
  ]);
  const { stdout } = await run("helm", [
    "template",
    component.name,
    chart,
    "--namespace",
    component.namespace,
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, component.name),
    ...sets,
  ]);
  return stdout;
}

test.each(otherOverlays)("a test client in %s fails the render, because allowTestClients is not set there", async (name) => {
  await assert.rejects(
    renderOverlay(name, await chartPath(), [
      "--set-json",
      `agentClients=${JSON.stringify(withFederated)}`,
      "--set-string",
      "lanesServiceClient.issuer=https://kubernetes.default.svc.cluster.local",
    ]),
    /The test client "test-lanes-session" renders only where allowTestClients is true, which only the local overlay sets/,
  );
});

test.each(["local", ...otherOverlays])("the default render of %s is byte-equal to its render with agentClients off, and holds no ServiceAccount and no ClientDefaultScopes of a test client", async (name) => {
  const chart = await chartPath();
  const rendered = await renderOverlay(name, chart);
  assert.equal(rendered, await renderOverlay(name, chart, ["--set", "agentClients.enabled=false"]));
  assert.deepEqual(documentsOf(rendered, "ServiceAccount"), []);
  assert.deepEqual(
    documentsOf(rendered, "ClientDefaultScopes").filter((document) => /^  name: test-/m.test(document)),
    [],
  );
});

test("a federated-jwt test client signs in with the token of its own ServiceAccount, as the subject of its name in the release namespace", async () => {
  const rendered = await renderWithTestClients(withFederated);
  const [client] = clientDocuments(rendered);
  assert.equal(fieldOf(client!, "clientAuthenticatorType"), "federated-jwt");
  assert.match(client!, /jwt\.credential\.issuer: "kubernetes-serviceaccounts"/);
  assert.match(client!, /jwt\.credential\.sub: "system:serviceaccount:keycloak:test-lanes-session"/);
});

test("a federated-jwt test client takes no client secret and no ExternalSecret", async () => {
  const rendered = await renderWithTestClients(withFederated);
  const [client] = clientDocuments(rendered);
  assert.doesNotMatch(client!, /clientSecretSecretRef/);
  assert.deepEqual(documentsOf(rendered, "ExternalSecret"), []);
  assert.doesNotMatch(rendered, /^\s+clientSecret:/m);
});

test("a federated-jwt test client renders a ServiceAccount of its name in the release namespace, which mounts no token", async () => {
  const [account, ...rest] = documentsOf(await renderWithTestClients(withFederated), "ServiceAccount");
  assert.equal(rest.length, 0, "the render holds one ServiceAccount");
  assert.match(account!, /^  name: test-lanes-session$/m);
  assert.match(account!, /^  namespace: keycloak$/m);
  assert.match(account!, /^automountServiceAccountToken: false$/m);
});

test("a federated-jwt test client takes the audience lanes and the product and suborg claims, as the other lanes clients do", async () => {
  const rendered = await renderWithTestClients(withFederated);
  assert.match(rendered, /includedCustomAudience: "lanes"/);
  assert.match(rendered, /claimName: kore_product\n\s+claimValue: "lanes"/);
  assert.match(rendered, /claimName: kore_suborg\n\s+claimValue: "factory"/);
});

test("a federated-jwt test client keeps the flow settings of the other audience clients", async () => {
  const [client] = clientDocuments(await renderWithTestClients(withFederated));
  assert.deepEqual(
    {
      serviceAccountsEnabled: fieldOf(client!, "serviceAccountsEnabled"),
      standardFlowEnabled: fieldOf(client!, "standardFlowEnabled"),
      directAccessGrantsEnabled: fieldOf(client!, "directAccessGrantsEnabled"),
      standardTokenExchangeEnabled: fieldOf(client!, "standardTokenExchangeEnabled"),
      fullScopeAllowed: fieldOf(client!, "fullScopeAllowed"),
      accessTokenLifespan: fieldOf(client!, "accessTokenLifespan"),
    },
    {
      serviceAccountsEnabled: "true",
      standardFlowEnabled: "false",
      directAccessGrantsEnabled: "false",
      standardTokenExchangeEnabled: "false",
      fullScopeAllowed: "false",
      accessTokenLifespan: '"300"',
    },
  );
});

test("a federated-jwt test client gets the default scope basic only, from a ClientDefaultScopes of its own that keeps the orphan rule", async () => {
  const documents = documentsOf(await renderWithTestClients(withFederated), "ClientDefaultScopes");
  assert.equal(documents.length, 1, "the render holds one ClientDefaultScopes");
  const [defaults] = documents;
  assert.equal(objectNameOf(defaults!), "test-lanes-session-default-scopes");
  assert.match(defaults!, /argocd\.argoproj\.io\/sync-options: Prune=false/);
  const { spec } = parse(defaults!) as {
    spec: {
      managementPolicies: string[];
      forProvider: { clientIdRef: { name: string }; defaultScopes: string[] };
    };
  };
  assert.deepEqual(spec.managementPolicies, ["Observe", "Create", "Update", "LateInitialize"]);
  assert.deepEqual(spec.forProvider.clientIdRef, { name: "test-lanes-session" });
  assert.deepEqual(spec.forProvider.defaultScopes, ["basic"]);
});

test("a federated-jwt test client takes the named Lanes scopes as optional scopes while lanes-token-scopes is on", async () => {
  const rendered = await render([
    "--set",
    "features.lanes-token-scopes=true",
    "--set-json",
    `agentClients=${JSON.stringify(withFederated)}`,
  ]);
  const [optional] = documentsOf(rendered, "ClientOptionalScopes");
  assert.deepEqual(
    parse(optional!).spec.forProvider.optionalScopes,
    ["read", "make-claim", "read-lane-record", "write-lane-record"],
  );
});

test("an agent client with a client secret renders no ServiceAccount and no ClientDefaultScopes", async () => {
  const rendered = await renderWith(twoRoles);
  assert.deepEqual(documentsOf(rendered, "ServiceAccount"), []);
  assert.deepEqual(documentsOf(rendered, "ClientDefaultScopes"), []);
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
  assert.deepEqual(documentsOf(await render(["--set", "agentClients.enabled=false"]), "ExternalSecret"), []);
});
