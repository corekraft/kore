import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import { componentValues, featureHelmArgs, findRoot, loadRepository, platformHelmArgs } from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "lanes-service-client";
const alias = "kubernetes-serviceaccounts";
const subject = "system:serviceaccount:lanes--local:lanes";
const issuer = "https://kubernetes.default.svc.cluster.local";
const orphan = ["Observe", "Create", "Update", "LateInitialize"];
const ownedKinds = ["AudienceProtocolMapper", "Client", "HardcodedClaimProtocolMapper", "KubernetesIdentityProvider"];
const disabled = { "lanesServiceClient.disabled": true };

type Values = Record<string, string | boolean>;

interface Resource {
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: { managementPolicies?: string[]; writeConnectionSecretToRef?: unknown; forProvider: Record<string, unknown> };
}

async function render(name: string, flagOn: boolean | undefined, values: Values = {}): Promise<string> {
  const base = await loadRepository(name);
  const repository = flagOn === undefined ? base : { ...base, environment: { ...base.environment, features: { ...base.environment.features, [flag]: flagOn } } };
  const component = repository.catalog.components.find((candidate) => candidate.name === "kore-platform-keycloak")!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => ["--values", join(repository.root, file)]);
  const sets = Object.entries(values).flatMap(([key, value]) => (typeof value === "boolean" ? ["--set", `${key}=${value}`] : ["--set-string", `${key}=${value}`]));
  const { stdout } = await run("helm", ["template", component.name, join(repository.root, "infra/charts/platform-keycloak"), "--namespace", component.namespace, ...valuesArgs, ...featureHelmArgs(repository.environment), ...platformHelmArgs(repository.environment, component.name), ...sets]);
  return stdout;
}

function withoutEnabled(resource: Resource): unknown {
  const forProvider = { ...resource.spec.forProvider };
  delete forProvider.enabled;
  return { ...resource, spec: { ...resource.spec, forProvider } };
}

async function resources(name: string, flagOn: boolean | undefined, values: Values = {}): Promise<Resource[]> {
  return parseAllDocuments(await render(name, flagOn, values))
    .map((document) => document.toJS() as Resource | null)
    .filter((document): document is Resource => document?.metadata?.name?.startsWith("lanes-service") === true);
}

let rendered: Promise<Resource[]> | undefined;
const localOn = (): Promise<Resource[]> => (rendered ??= resources("local", true));

async function one(kind: string): Promise<Resource> {
  const matches = (await localOn()).filter((resource) => resource.kind === kind);
  assert.equal(matches.length, 1, `the render holds one ${kind}`);
  return matches[0] as Resource;
}

test.each([
  ["local", false],
  ["nonprod", false],
  ["vps", undefined],
  ["managed-example", undefined],
  ["prod", undefined],
])("%s declares the flag as %s, and no other overlay declares it", async (name, value) => {
  assert.equal((await loadRepository(name)).environment.features?.[flag], value);
});

test("with the flag off, nonprod renders no object of the Lanes service client, so nothing reaches a cluster", async () => {
  assert.deepEqual(await resources("nonprod", false), []);
});

test("with the flag off, local renders only the Kubernetes identity provider, which its federated-jwt test clients need", async () => {
  assert.deepEqual((await resources("local", false)).map((resource) => resource.kind), ["KubernetesIdentityProvider"]);
});

test("with the flag off, an empty issuer fails the render, because the test clients need the identity provider", async () => {
  await assert.rejects(render("local", false, { "lanesServiceClient.issuer": "" }), /The Lanes service client has no issuer\. Set lanesServiceClient\.issuer/);
});

test("with the flag on, the render names the four objects of the Lanes service client and no other object of that name", async () => {
  assert.deepEqual((await localOn()).map((resource) => resource.kind).sort(), ownedKinds);
});

test("with the flag off and disabled true, the four objects still render and the Client is disabled", async () => {
  const owned = await resources("local", false, disabled);
  assert.deepEqual(owned.map((resource) => resource.kind).sort(), ownedKinds);
  assert.equal(owned.find((resource) => resource.kind === "Client")?.spec.forProvider.enabled, false);
});

test("with the flag on and disabled true, the Client is disabled too", async () => {
  const owned = await resources("local", true, disabled);
  assert.equal(owned.find((resource) => resource.kind === "Client")?.spec.forProvider.enabled, false);
});

test("with the flag on and disabled false, the Client is enabled", async () => {
  assert.equal((await one("Client")).spec.forProvider.enabled, true);
});

test("disabled changes only the Client's enabled, so the four objects match the enabled render with the flag on and off", async () => {
  const enabledOwned = (await localOn()).map(withoutEnabled);
  assert.deepEqual((await resources("local", true, disabled)).map(withoutEnabled), enabledOwned);
  assert.deepEqual((await resources("local", false, disabled)).map(withoutEnabled), enabledOwned);
});

test("the Client takes federated-jwt as its client authenticator, and no client secret", async () => {
  const client = await one("Client");
  assert.equal(client.metadata.name, "lanes-service");
  assert.equal(client.spec.forProvider.realmId, "platform");
  assert.equal(client.spec.forProvider.clientAuthenticatorType, "federated-jwt");
  assert.equal(client.spec.writeConnectionSecretToRef, undefined);
  assert.equal("clientSecretSecretRef" in client.spec.forProvider, false);
  assert.doesNotMatch(await render("local", true), /^\s+clientSecret:/m);
});

test.each([
  ["accessType", "CONFIDENTIAL"],
  ["serviceAccountsEnabled", true],
  ["standardFlowEnabled", false],
  ["implicitFlowEnabled", false],
  ["directAccessGrantsEnabled", false],
  ["oauth2DeviceAuthorizationGrantEnabled", false],
  ["standardTokenExchangeEnabled", false],
  ["fullScopeAllowed", false],
])("the Client sets %s to %s, so it takes client credentials only", async (field, value) => {
  assert.equal((await one("Client")).spec.forProvider[field], value);
});

test("the Client's access token lives 300 seconds", async () => {
  assert.equal((await one("Client")).spec.forProvider.accessTokenLifespan, "300");
});

test("the Client names the identity provider alias and the subject of the Lanes ServiceAccount, so Keycloak accepts only that pod's token", async () => {
  assert.deepEqual((await one("Client")).spec.forProvider.extraConfig, {
    "jwt.credential.issuer": alias,
    "jwt.credential.sub": subject,
  });
});

test("the audience mapper puts agent-runtime in the access token only, and in no ID token", async () => {
  const { forProvider } = (await one("AudienceProtocolMapper")).spec;
  assert.deepEqual(
    { audience: forProvider.includedCustomAudience, access: forProvider.addToAccessToken, id: forProvider.addToIdToken, client: forProvider.clientIdRef },
    { audience: "agent-runtime", access: true, id: false, client: { name: "lanes-service" } },
  );
});

test("the suborg claim puts factory in kore_suborg of the access token only", async () => {
  const { forProvider } = (await one("HardcodedClaimProtocolMapper")).spec;
  assert.deepEqual(
    { claim: forProvider.claimName, value: forProvider.claimValue, access: forProvider.addToAccessToken, id: forProvider.addToIdToken, userinfo: forProvider.addToUserinfo },
    { claim: "kore_suborg", value: "factory", access: true, id: false, userinfo: false },
  );
});

test("the Kubernetes identity provider trusts the local issuer, in the realm platform, and is enabled", async () => {
  const { forProvider } = (await one("KubernetesIdentityProvider")).spec;
  assert.deepEqual(
    { alias: forProvider.alias, providerId: forProvider.providerId, issuer: forProvider.issuer, realm: forProvider.realm, enabled: forProvider.enabled },
    { alias, providerId: "kubernetes", issuer, realm: "platform", enabled: true },
  );
});

test("the chart renders no Execution, because a new realm already holds federated-jwt in the clients flow", async () => {
  assert.deepEqual(
    (await localOn()).filter((resource) => resource.kind === "Execution").map((resource) => resource.metadata.name),
    [],
  );
});

test("every object keeps the orphan rule and the Prune=false annotation, so a removal from git deletes nothing", async () => {
  for (const resource of await localOn()) {
    const label = `${resource.kind} ${resource.metadata.name}`;
    assert.deepEqual(resource.spec.managementPolicies, orphan, `${label} keeps the orphan rule`);
    assert.equal(resource.metadata.annotations?.["argocd.argoproj.io/sync-options"], "Prune=false", `${label} keeps Prune=false`);
  }
});

test.each([
  ["a client id that is no SPIFFE id", "lanesServiceClient.clientId", "lanes", /The Lanes service client has no SPIFFE client id\. Set lanesServiceClient\.clientId to spiffe:\/\/cluster\.local\/ns\/<namespace>\/sa\/<serviceaccount>/],
  ["an empty issuer", "lanesServiceClient.issuer", "", /The Lanes service client has no issuer\. Set lanesServiceClient\.issuer to the issuer of the cluster's ServiceAccount tokens\./],
])("refuses %s, and names the value to set", async (_label, key, value, message) => {
  await assert.rejects(render("local", true, { [key]: value }), message);
});

test("with disabled true and the flag off, an empty issuer still fails the render, because the objects still render", async () => {
  await assert.rejects(
    render("local", false, { ...disabled, "lanesServiceClient.issuer": "" }),
    /The Lanes service client has no issuer\. Set lanesServiceClient\.issuer/,
  );
});

test("the schema refuses a disabled value that is a string, and a misspelled key such as disable, so the render fails", async () => {
  const chart = join(await findRoot(), "infra/charts/platform-keycloak");
  await assert.rejects(
    run("helm", ["template", "kore-platform-keycloak", chart, "--namespace", "keycloak", "--set-string", "lanesServiceClient.disabled=false"]),
    /at '\/lanesServiceClient\/disabled'/,
  );
  await assert.rejects(
    run("helm", ["template", "kore-platform-keycloak", chart, "--namespace", "keycloak", "--set", "lanesServiceClient.disable=true"]),
    /additional properties 'disable' not allowed/,
  );
});
