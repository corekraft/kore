import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  componentValues,
  featureHelmArgs,
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

interface Resource {
  apiVersion: string;
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: {
    managementPolicies?: string[];
    providerConfigRef?: { kind: string; name: string };
    forProvider: Record<string, unknown>;
  };
}

async function render(
  set: string[] = [],
  environment = "local",
): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository(environment);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(root, file),
  ]);
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

const enabled = ["--set", "features.agent-runtime-owner-client=true"];

const disabled = ["--set", "agentRuntimeOwnerClient.disabled=true"];

const ownedKinds = [
  "AudienceProtocolMapper",
  "Client",
  "ClientDefaultScopes",
  "ClientOptionalScopes",
];

function withoutEnabled(resource: Resource): unknown {
  const forProvider = { ...resource.spec.forProvider };
  delete forProvider.enabled;
  return { ...resource, spec: { ...resource.spec, forProvider } };
}

async function resources(set: string[] = enabled): Promise<Resource[]> {
  const documents = parseAllDocuments(await render(set)).map(
    (document) => document.toJS() as Resource | null,
  );
  return documents.filter(
    (document): document is Resource => document !== null,
  );
}

async function ownerResources(set: string[] = enabled): Promise<Resource[]> {
  return (await resources(set)).filter((resource) =>
    resource.metadata.name.startsWith("kore-terminal"),
  );
}

async function onlyOf(kind: string): Promise<Resource> {
  const matches = (await resources()).filter(
    (resource) =>
      resource.kind === kind && resource.metadata.name !== "kore-lanes-person",
  );
  assert.equal(matches.length, 1, `the enabled chart renders one ${kind}`);
  return matches[0] as Resource;
}

test("the default render names no kore-terminal object, so with the flag off nothing reaches a cluster", async () => {
  assert.deepEqual(await ownerResources([]), []);
});

test("the default render of nonprod names the four kore-terminal objects with the Client enabled, and the default render of local names none", async () => {
  const local = parseAllDocuments(await render([], "local")).map(
    (document) => document.toJS() as Resource | null,
  );
  assert.deepEqual(
    local.filter(
      (document) =>
        document !== null && document.metadata.name.startsWith("kore-terminal"),
    ),
    [],
  );
  const nonprod = (
    parseAllDocuments(await render([], "nonprod")).map(
      (document) => document.toJS() as Resource | null,
    )
  ).filter(
    (document): document is Resource =>
      document !== null && document.metadata.name.startsWith("kore-terminal"),
  );
  assert.deepEqual(nonprod.map((resource) => resource.kind).sort(), ownedKinds);
  const client = nonprod.find((resource) => resource.kind === "Client");
  assert.equal(client?.spec.forProvider.enabled, true);
});

test("with the flag on and no disabled value, the kore-terminal Client is enabled", async () => {
  assert.equal((await onlyOf("Client")).spec.forProvider.enabled, true);
});

test("with the flag off and disabled true, the four kore-terminal objects still render and the Client is disabled", async () => {
  const owned = await ownerResources(disabled);
  assert.deepEqual(owned.map((resource) => resource.kind).sort(), ownedKinds);
  const client = owned.find((resource) => resource.kind === "Client");
  assert.equal(client?.spec.forProvider.enabled, false);
});

test("with the flag on and disabled true, the kore-terminal Client is disabled", async () => {
  const owned = await ownerResources([...enabled, ...disabled]);
  const client = owned.find((resource) => resource.kind === "Client");
  assert.equal(client?.spec.forProvider.enabled, false);
});

test("disabled changes only the Client's enabled, so the names, Orphan and Prune=false of the four objects match the enabled render", async () => {
  const enabledOwned = (await ownerResources()).map(withoutEnabled);
  assert.deepEqual(
    (await ownerResources(disabled)).map(withoutEnabled),
    enabledOwned,
  );
  assert.deepEqual(
    (await ownerResources([...enabled, ...disabled])).map(withoutEnabled),
    enabledOwned,
  );
});

test("the schema refuses a disabled value that is a string, and a misspelled key such as disable, so the render fails", async () => {
  await assert.rejects(
    render(["--set-string", "agentRuntimeOwnerClient.disabled=false"]),
    /at '\/agentRuntimeOwnerClient\/disabled'/,
  );
  await assert.rejects(
    render(["--set", "agentRuntimeOwnerClient.disable=true"]),
    /additional properties 'disable' not allowed/,
  );
});

test("with the flag on the render holds one Client named kore-terminal in the platform realm, with the client id kore-terminal", async () => {
  const client = await onlyOf("Client");
  assert.equal(client.metadata.name, "kore-terminal");
  assert.equal(client.spec.forProvider.realmId, "platform");
  assert.equal(client.spec.forProvider.clientId, "kore-terminal");
});

test("the kore-terminal Client is public and takes the device authorization grant only, with no secret and no token exchange", async () => {
  const { forProvider } = (await onlyOf("Client")).spec;
  assert.deepEqual(
    {
      accessType: forProvider.accessType,
      oauth2DeviceAuthorizationGrantEnabled:
        forProvider.oauth2DeviceAuthorizationGrantEnabled,
      standardFlowEnabled: forProvider.standardFlowEnabled,
      implicitFlowEnabled: forProvider.implicitFlowEnabled,
      directAccessGrantsEnabled: forProvider.directAccessGrantsEnabled,
      serviceAccountsEnabled: forProvider.serviceAccountsEnabled,
      standardTokenExchangeEnabled: forProvider.standardTokenExchangeEnabled,
      hasClientSecret: "clientSecretSecretRef" in forProvider,
    },
    {
      accessType: "PUBLIC",
      oauth2DeviceAuthorizationGrantEnabled: true,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      serviceAccountsEnabled: false,
      standardTokenExchangeEnabled: false,
      hasClientSecret: false,
    },
  );
});

test("the kore-terminal Client gives an access token of five minutes and keeps refresh tokens on", async () => {
  const { forProvider } = (await onlyOf("Client")).spec;
  assert.deepEqual(
    {
      accessTokenLifespan: forProvider.accessTokenLifespan,
      useRefreshTokens: forProvider.useRefreshTokens,
    },
    { accessTokenLifespan: "300", useRefreshTokens: true },
  );
});

test("the kore-terminal Client sets no session limit and no redirect, so the session limits of the realm apply", async () => {
  const { forProvider } = (await onlyOf("Client")).spec;
  for (const field of [
    "clientSessionIdleTimeout",
    "clientSessionMaxLifespan",
    "clientOfflineSessionIdleTimeout",
    "clientOfflineSessionMaxLifespan",
    "redirectUris",
    "validRedirectUris",
    "webOrigins",
    "rootUrl",
    "baseUrl",
  ]) {
    assert.equal(
      field in forProvider,
      false,
      `the kore-terminal Client does not set ${field}`,
    );
  }
});

test("the audience mapper adds the custom audience agent-runtime to the access token of kore-terminal and to no ID token, and names no client audience", async () => {
  const mapper = await onlyOf("AudienceProtocolMapper");
  assert.deepEqual(
    {
      realmId: mapper.spec.forProvider.realmId,
      clientIdRef: mapper.spec.forProvider.clientIdRef,
      includedCustomAudience: mapper.spec.forProvider.includedCustomAudience,
      hasIncludedClientAudience:
        "includedClientAudience" in mapper.spec.forProvider,
      addToAccessToken: mapper.spec.forProvider.addToAccessToken,
      addToIdToken: mapper.spec.forProvider.addToIdToken,
    },
    {
      realmId: "platform",
      clientIdRef: { name: "kore-terminal" },
      includedCustomAudience: "agent-runtime",
      hasIncludedClientAudience: false,
      addToAccessToken: true,
      addToIdToken: false,
    },
  );
});

test("the default scopes of kore-terminal are basic only, so the render adds no default scope beyond it", async () => {
  const scopes = await onlyOf("ClientDefaultScopes");
  assert.deepEqual(
    {
      realmId: scopes.spec.forProvider.realmId,
      clientIdRef: scopes.spec.forProvider.clientIdRef,
      defaultScopes: scopes.spec.forProvider.defaultScopes,
    },
    {
      realmId: "platform",
      clientIdRef: { name: "kore-terminal" },
      defaultScopes: ["basic"],
    },
  );
});

test("the optional scopes of kore-terminal are exactly address, phone and microprofile-jwt, and offline_access is not among them", async () => {
  const scopes = await onlyOf("ClientOptionalScopes");
  assert.deepEqual(
    {
      realmId: scopes.spec.forProvider.realmId,
      clientIdRef: scopes.spec.forProvider.clientIdRef,
      optionalScopes: scopes.spec.forProvider.optionalScopes,
    },
    {
      realmId: "platform",
      clientIdRef: { name: "kore-terminal" },
      optionalScopes: ["address", "phone", "microprofile-jwt"],
    },
  );
});

test("no kore-terminal object names the kore_suborg claim, so the chart adds no suborg claim to its token", async () => {
  assert.doesNotMatch(JSON.stringify(await ownerResources()), /kore_suborg/);
});

test("each kore-terminal object is declared in the Keycloak API group that holds its kind, so the apply finds the kind", async () => {
  const owned = await ownerResources();
  assert.deepEqual(
    Object.fromEntries(
      owned.map((resource) => [resource.kind, resource.apiVersion]),
    ),
    {
      Client: "openidclient.keycloak.m.crossplane.io/v1alpha1",
      ClientDefaultScopes: "openidclient.keycloak.m.crossplane.io/v1alpha1",
      ClientOptionalScopes: "openidclient.keycloak.m.crossplane.io/v1alpha1",
      AudienceProtocolMapper: "openidgroup.keycloak.m.crossplane.io/v1alpha1",
    },
  );
});

test("each kore-terminal object keeps the orphan rule and is never pruned by a sync, like the other Keycloak clients", async () => {
  const owned = await ownerResources();
  assert.deepEqual(owned.map((resource) => resource.kind).sort(), [
    "AudienceProtocolMapper",
    "Client",
    "ClientDefaultScopes",
    "ClientOptionalScopes",
  ]);
  for (const resource of owned) {
    assert.deepEqual(
      resource.spec.managementPolicies,
      ["Observe", "Create", "Update", "LateInitialize"],
      `${resource.kind} keeps the orphan rule`,
    );
    assert.equal(
      resource.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
      `${resource.kind} is never pruned by a sync`,
    );
    assert.deepEqual(resource.spec.providerConfigRef, {
      kind: "ClusterProviderConfig",
      name: "keycloak",
    });
  }
});
