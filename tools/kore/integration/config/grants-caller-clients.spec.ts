import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  componentValues,
  featureHelmArgs,
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "grants-caller-clients";
const flagOn = ["--set", `features.${flag}=true`];
const orphan = ["Observe", "Create", "Update", "LateInitialize"];
const grantsReader = {
  name: "agent-grants-reader",
  clientId: "spiffe://kore.test/ns/agents--local/sa/grants-reader",
  credential: "client-secret",
  displayName: "Grants reader",
  audience: "grants",
  suborg: "factory",
};

interface Resource {
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: {
    managementPolicies?: string[];
    forProvider: Record<string, unknown>;
  };
}

async function render(environment: string, set: string[] = []): Promise<string> {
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

async function documents(rendered: string): Promise<Resource[]> {
  return parseAllDocuments(rendered)
    .map((document) => document.toJS() as Resource | null)
    .filter((document): document is Resource => document?.metadata?.name !== undefined);
}

async function cliObjects(environment: string, set: string[] = []): Promise<Resource[]> {
  return (await documents(await render(environment, set))).filter((resource) =>
    resource.metadata.name.startsWith("kore-grants-cli"),
  );
}

function agentClients(client: Record<string, unknown>): string[] {
  return ["--set-json", `agentClients=${JSON.stringify({ enabled: true, clients: [client] })}`];
}

function one(objects: Resource[], kind: string, name: string): Resource {
  const matches = objects.filter((resource) => resource.kind === kind && resource.metadata.name === name);
  assert.equal(matches.length, 1, `the render holds one ${kind} named ${name}`);
  return matches[0] as Resource;
}

test.each([
  ["local", false],
  ["nonprod", false],
  ["vps", undefined],
  ["managed-example", undefined],
  ["prod", undefined],
])("%s declares the flag grants-caller-clients as %s, and no other overlay declares it", async (name, value) => {
  assert.equal((await loadRepository(name)).environment.features?.[flag], value);
});

test.each(["local", "nonprod"])("with the flag off, %s renders no kore-grants-cli object, so nothing reaches a cluster", async (name) => {
  assert.deepEqual(await cliObjects(name), []);
});

test("with the flag on, the render holds the kore-grants-cli Client, its audience mapper and its two scope lists, and no other object of that name", async () => {
  assert.deepEqual(
    (await cliObjects("local", flagOn)).map((resource) => resource.kind).sort(),
    ["AudienceProtocolMapper", "Client", "ClientDefaultScopes", "ClientOptionalScopes"],
  );
});

test("the kore-grants-cli Client takes the limits of kore-terminal: a 300-second access token, refresh tokens, and no full scope", async () => {
  const { forProvider } = one(await cliObjects("local", flagOn), "Client", "kore-grants-cli").spec;
  assert.deepEqual(
    { lifespan: forProvider.accessTokenLifespan, refresh: forProvider.useRefreshTokens, fullScope: forProvider.fullScopeAllowed },
    { lifespan: "300", refresh: true, fullScope: false },
  );
});

test("the kore-grants-cli default scopes are basic only", async () => {
  const { forProvider } = one(await cliObjects("local", flagOn), "ClientDefaultScopes", "kore-grants-cli-default-scopes").spec;
  assert.deepEqual(
    { scopes: forProvider.defaultScopes, client: forProvider.clientIdRef },
    { scopes: ["basic"], client: { name: "kore-grants-cli" } },
  );
});

test("the kore-grants-cli optional scopes are address, phone and microprofile-jwt, so a person cannot ask for offline_access", async () => {
  const { forProvider } = one(await cliObjects("local", flagOn), "ClientOptionalScopes", "kore-grants-cli-optional-scopes").spec;
  assert.deepEqual(forProvider.optionalScopes, ["address", "phone", "microprofile-jwt"]);
});

test("the kore-grants-cli Client is public and takes the device authorization grant only", async () => {
  const client = one(await cliObjects("local", flagOn), "Client", "kore-grants-cli");
  assert.deepEqual(
    {
      realmId: client.spec.forProvider.realmId,
      clientId: client.spec.forProvider.clientId,
      enabled: client.spec.forProvider.enabled,
      accessType: client.spec.forProvider.accessType,
      device: client.spec.forProvider.oauth2DeviceAuthorizationGrantEnabled,
      standardFlow: client.spec.forProvider.standardFlowEnabled,
      implicitFlow: client.spec.forProvider.implicitFlowEnabled,
      directAccessGrants: client.spec.forProvider.directAccessGrantsEnabled,
      serviceAccounts: client.spec.forProvider.serviceAccountsEnabled,
      tokenExchange: client.spec.forProvider.standardTokenExchangeEnabled,
    },
    {
      realmId: "platform",
      clientId: "kore-grants-cli",
      enabled: true,
      accessType: "PUBLIC",
      device: true,
      standardFlow: false,
      implicitFlow: false,
      directAccessGrants: false,
      serviceAccounts: false,
      tokenExchange: false,
    },
  );
});

test("the kore-grants-cli Client holds no client secret, so the device sign-in needs none", async () => {
  const rendered = await render("local", flagOn);
  assert.equal("clientSecretSecretRef" in one(await cliObjects("local", flagOn), "Client", "kore-grants-cli").spec.forProvider, false);
  assert.doesNotMatch(rendered, /^\s+clientSecret:/m);
  assert.doesNotMatch(rendered, /name: kore-grants-cli-oidc/);
});

test("the audience mapper puts grants in the access token of the kore-grants-cli Client only, and in no ID token", async () => {
  const { forProvider } = one(await cliObjects("local", flagOn), "AudienceProtocolMapper", "kore-grants-cli-audience").spec;
  assert.deepEqual(
    {
      audience: forProvider.includedCustomAudience,
      access: forProvider.addToAccessToken,
      id: forProvider.addToIdToken,
      client: forProvider.clientIdRef,
    },
    { audience: "grants", access: true, id: false, client: { name: "kore-grants-cli" } },
  );
});

test("the kore-grants-cli objects hold no kore_suborg claim, so a person's token has no home suborg", async () => {
  const objects = await cliObjects("local", flagOn);
  assert.equal(objects.some((resource) => resource.kind === "HardcodedClaimProtocolMapper"), false);
});

test("every kore-grants-cli object keeps the orphan rule and the Prune=false annotation", async () => {
  for (const resource of await cliObjects("local", flagOn)) {
    const label = `${resource.kind} ${resource.metadata.name}`;
    assert.deepEqual(resource.spec.managementPolicies, orphan, `${label} keeps the orphan rule`);
    assert.equal(resource.metadata.annotations?.["argocd.argoproj.io/sync-options"], "Prune=false", `${label} keeps Prune=false`);
  }
});

function withoutEnabled(resource: Resource): unknown {
  const forProvider = { ...resource.spec.forProvider };
  delete forProvider.enabled;
  return { ...resource, spec: { ...resource.spec, forProvider } };
}

test("with disabled true and the flag off, the four kore-grants-cli objects still render and the Client is disabled", async () => {
  const objects = await cliObjects("local", ["--set", "grantsCliClient.disabled=true"]);
  assert.deepEqual(
    objects.map((resource) => resource.kind).sort(),
    ["AudienceProtocolMapper", "Client", "ClientDefaultScopes", "ClientOptionalScopes"],
  );
  assert.equal(one(objects, "Client", "kore-grants-cli").spec.forProvider.enabled, false);
});

test("with disabled true and the flag on, the Client is disabled too", async () => {
  const objects = await cliObjects("local", [...flagOn, "--set", "grantsCliClient.disabled=true"]);
  assert.equal(one(objects, "Client", "kore-grants-cli").spec.forProvider.enabled, false);
});

test("disabled changes only the Client's enabled, so the objects match the enabled render with the flag on and off", async () => {
  const enabledObjects = (await cliObjects("local", flagOn)).map(withoutEnabled);
  assert.deepEqual(
    (await cliObjects("local", [...flagOn, "--set", "grantsCliClient.disabled=true"])).map(withoutEnabled),
    enabledObjects,
  );
  assert.deepEqual(
    (await cliObjects("local", ["--set", "grantsCliClient.disabled=true"])).map(withoutEnabled),
    enabledObjects,
  );
});

test("the schema refuses a disabled value that is a string, so the render fails at that key", async () => {
  await assert.rejects(
    render("local", [...flagOn, "--set-string", "grantsCliClient.disabled=false"]),
    /at '\/grantsCliClient\/disabled'/,
  );
});

test("with the flag off, an agent client with the audience grants fails the render, and the message names the flag", async () => {
  await assert.rejects(
    render("local", agentClients(grantsReader)),
    /The agent client "agent-grants-reader" names the audience "grants", which needs the flag grants-caller-clients\./,
  );
});

test("with the flag on, an agent client with the audience grants and a suborg gets its audience mapper and the suborg claim", async () => {
  const objects = await documents(await render("local", [...flagOn, ...agentClients(grantsReader)]));
  assert.equal(one(objects, "AudienceProtocolMapper", "agent-grants-reader-audience").spec.forProvider.includedCustomAudience, "grants");
  assert.equal(one(objects, "HardcodedClaimProtocolMapper", "agent-grants-reader-suborg").spec.forProvider.claimValue, "factory");
});

test("with the flag on, an agent client with the audience grants and no suborg fails the render, and names the client", async () => {
  await assert.rejects(
    render("local", [...flagOn, ...agentClients({ ...grantsReader, suborg: undefined })]),
    /The agent client "agent-grants-reader" names the audience "grants" but no suborg/,
  );
});

test("with the flag on, an agent client with the audience grants and a product fails the render, and names the product", async () => {
  await assert.rejects(
    render("local", [...flagOn, ...agentClients({ ...grantsReader, product: "lanes" })]),
    /The agent client "agent-grants-reader" takes the audience "grants", which names no product\./,
  );
});

test("with the flag on, an agent client with the audience grants and scopes fails the render, and names the audience", async () => {
  await assert.rejects(
    render("local", [...flagOn, ...agentClients({ ...grantsReader, scopes: ["lanes.tickets.read"] })]),
    /The agent client "agent-grants-reader" takes the audience "grants", which names no scopes\./,
  );
});
