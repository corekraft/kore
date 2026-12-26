import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  flag,
  localId,
  nonprodId,
  objectPrefix,
  ownedKinds,
  render,
  resources,
  type Resource,
} from "./agent-runtime-operator-client-support.js";

const enabledNonprod = { flagOn: true };

async function onlyOf(
  name: string,
  kind: string,
  options: Parameters<typeof render>[1] = {},
): Promise<Resource> {
  const matches = (await resources(name, options)).filter(
    (resource) => resource.kind === kind,
  );
  assert.equal(matches.length, 1, `${name} renders one ${kind}`);
  return matches[0] as Resource;
}

test("the flag is off in local and on in nonprod, and no other overlay declares it", async () => {
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.[flag], false, "local keeps it off");
  const nonprod = await loadRepository("nonprod");
  assert.equal(nonprod.environment.features?.[flag], true, "nonprod turns it on");
  for (const name of ["vps", "managed-example", "prod"]) {
    const { environment } = await loadRepository(name);
    assert.equal(
      environment.features?.[flag],
      undefined,
      `${name} does not declare ${flag}`,
    );
  }
});

test("the default render of nonprod names the five agent-runtime-operator objects, and the default render of local names none", async () => {
  assert.deepEqual(await resources("local"), []);
  assert.deepEqual(
    (await resources("nonprod")).map((resource) => resource.kind).sort(),
    ownedKinds,
  );
});

test("with the flag set off in nonprod, the render names no agent-runtime-operator object, so nothing reaches a cluster", async () => {
  assert.deepEqual(await resources("nonprod", { flagOn: false }), []);
});

test("with the flag on in local, the Client is named agent-runtime-operator and its client id is the SPIFFE id of agents--local", async () => {
  const client = await onlyOf("local", "Client", { flagOn: true });
  assert.equal(client.metadata.name, objectPrefix);
  assert.equal(client.spec.forProvider.realmId, "platform");
  assert.equal(client.spec.forProvider.clientId, localId);
});

test("with the flag on in nonprod, the Client client id is the SPIFFE id of agents--nonprod, and it is enabled", async () => {
  const client = await onlyOf("nonprod", "Client", enabledNonprod);
  assert.equal(client.spec.forProvider.clientId, nonprodId);
  assert.equal(client.spec.forProvider.enabled, true);
});

test("the Client takes the client credentials grant only, with a confidential secret, no browser flow, no device grant, no direct grant and no token exchange", async () => {
  const { forProvider } = (await onlyOf("nonprod", "Client", enabledNonprod))
    .spec;
  assert.deepEqual(
    {
      accessType: forProvider.accessType,
      serviceAccountsEnabled: forProvider.serviceAccountsEnabled,
      standardFlowEnabled: forProvider.standardFlowEnabled,
      implicitFlowEnabled: forProvider.implicitFlowEnabled,
      directAccessGrantsEnabled: forProvider.directAccessGrantsEnabled,
      oauth2DeviceAuthorizationGrantEnabled:
        forProvider.oauth2DeviceAuthorizationGrantEnabled,
      standardTokenExchangeEnabled: forProvider.standardTokenExchangeEnabled,
    },
    {
      accessType: "CONFIDENTIAL",
      serviceAccountsEnabled: true,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      oauth2DeviceAuthorizationGrantEnabled: false,
      standardTokenExchangeEnabled: false,
    },
  );
});

test("the Client holds an access token of 300 seconds and gets no full scope", async () => {
  const { forProvider } = (await onlyOf("nonprod", "Client", enabledNonprod))
    .spec;
  assert.equal(forProvider.accessTokenLifespan, "300");
  assert.equal(forProvider.fullScopeAllowed, false);
});

test("the Client writes its secret to the connection Secret agent-runtime-operator-oidc in namespace keycloak, and the render holds no client secret value", async () => {
  const client = await onlyOf("nonprod", "Client", enabledNonprod);
  assert.equal(client.metadata.namespace, "keycloak");
  assert.deepEqual(client.spec.writeConnectionSecretToRef, {
    name: "agent-runtime-operator-oidc",
  });
  assert.equal("clientSecretSecretRef" in client.spec.forProvider, false);
  const rendered = await render("nonprod", enabledNonprod);
  assert.doesNotMatch(rendered, /^\s+clientSecret:/m);
});

test("the audience mapper adds agent-runtime to the access token only, and to no ID token", async () => {
  const mapper = await onlyOf(
    "nonprod",
    "AudienceProtocolMapper",
    enabledNonprod,
  );
  assert.equal(mapper.spec.forProvider.includedCustomAudience, "agent-runtime");
  assert.equal(mapper.spec.forProvider.addToAccessToken, true);
  assert.equal(mapper.spec.forProvider.addToIdToken, false);
  assert.deepEqual(mapper.spec.forProvider.clientIdRef, {
    name: objectPrefix,
  });
});

test("the suborg claim puts factory in kore_suborg of the access token only", async () => {
  const mapper = await onlyOf(
    "nonprod",
    "HardcodedClaimProtocolMapper",
    enabledNonprod,
  );
  assert.equal(mapper.spec.forProvider.claimName, "kore_suborg");
  assert.equal(mapper.spec.forProvider.claimValue, "factory");
  assert.equal(mapper.spec.forProvider.addToAccessToken, true);
  assert.equal(mapper.spec.forProvider.addToIdToken, false);
  assert.equal(mapper.spec.forProvider.addToUserinfo, false);
});

test("the default scopes are basic only", async () => {
  const scopes = await onlyOf("nonprod", "ClientDefaultScopes", enabledNonprod);
  assert.deepEqual(scopes.spec.forProvider.defaultScopes, ["basic"]);
});

test("no optional scope is set, so Keycloak's realm defaults do not add one", async () => {
  const scopes = await onlyOf("nonprod", "ClientOptionalScopes", enabledNonprod);
  assert.deepEqual(scopes.spec.forProvider.optionalScopes, []);
});

test("the client has no role: the render holds only its client, its two mappers and its two scope lists", async () => {
  const owned = await resources("nonprod", enabledNonprod);
  assert.deepEqual(owned.map((resource) => resource.kind).sort(), ownedKinds);
});
