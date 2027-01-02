import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { test } from "vitest";
import {
  componentValues,
  findRoot,
  loadRepository,
} from "../../src/config/index.js";
import {
  chartPath,
  clientDocuments,
  documentsOf,
  fieldOf,
  flagOn,
  objectNameOf,
  render,
  renderOverlay,
  renderWith,
  renderWithTestClients,
} from "./platform-keycloak-agent-clients-support.js";

test("with lanes-token-scopes on, the local render holds the three test clients of the Lanes audience, by clientId as their SPIFFE ids", async () => {
  assert.deepEqual(
    clientDocuments(await render(flagOn))
      .map((document) => fieldOf(document, "clientId"))
      .sort((a, b) => String(a).localeCompare(String(b))),
    [
      "spiffe://cluster.local/ns/keycloak/sa/test-lanes-envoy",
      "spiffe://cluster.local/ns/keycloak/sa/test-lanes-reviewer",
      "spiffe://cluster.local/ns/keycloak/sa/test-lanes-session",
    ],
  );
});

test("with lanes-token-scopes on, the local overlay gives the envoy accept-work and no recommend, the reviewer recommend alone, and the worker neither", async () => {
  const scopesByClient = Object.fromEntries(
    documentsOf(await render(flagOn), "ClientOptionalScopes").map((document) => [
      /^  name: (.+)-lanes-scopes$/m.exec(document)![1],
      [...document.matchAll(/^      - "([^"]+)"$/gm)].map((match) => match[1]),
    ]),
  );
  assert.ok(scopesByClient["test-lanes-envoy"]!.includes("accept-work"));
  assert.ok(!scopesByClient["test-lanes-envoy"]!.includes("recommend"));
  assert.deepEqual(scopesByClient["test-lanes-reviewer"], ["recommend"]);
  assert.ok(!scopesByClient["test-lanes-session"]!.includes("accept-work"));
  assert.ok(!scopesByClient["test-lanes-session"]!.includes("recommend"));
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
