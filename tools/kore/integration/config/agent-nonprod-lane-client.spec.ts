import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "agent-nonprod-lane-client";
const clientName = "agent-nonprod-lane";
const secretName = "agent-nonprod-lane-oidc";
const fourteenDays = 14 * 24 * 60 * 60;
const orphanPolicies = ["Observe", "Create", "Update", "LateInitialize"];
const flagOn = ["--set", `features.${flag}=true`];

interface Managed {
  apiVersion: string;
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: {
    managementPolicies?: string[];
    writeConnectionSecretToRef?: { name: string };
    forProvider: Record<string, unknown>;
  };
}

async function render(set: string[] = []): Promise<Managed[]> {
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
  return parseAllDocuments(stdout)
    .map((document) => document.toJSON() as Managed | null)
    .filter((object): object is Managed => object !== null);
}

const laneObjects = (objects: Managed[]): Managed[] =>
  objects.filter((object) => object.metadata.name.startsWith(clientName));

function objectOf(objects: Managed[], kind: string): Managed {
  const matches = laneObjects(objects).filter(
    (object) => object.kind === kind,
  );
  assert.equal(matches.length, 1, `the render holds one ${kind} of the lane`);
  return matches[0] as Managed;
}

test("with the flag off the render holds no object of the lane client and no realm events object", async () => {
  const objects = await render();
  assert.deepEqual(laneObjects(objects), []);
  assert.deepEqual(
    objects.filter((object) => object.kind === "RealmEvents"),
    [],
  );
});

test("with the flag on the Client names no secret and writes the connection Secret agent-nonprod-lane-oidc", async () => {
  const client = objectOf(await render(flagOn), "Client");
  assert.equal(client.metadata.name, clientName);
  assert.equal(client.spec.forProvider.clientId, clientName);
  assert.equal(client.spec.forProvider.clientSecretSecretRef, undefined);
  assert.equal(client.spec.writeConnectionSecretToRef?.name, secretName);
});

test("with the flag on the Client takes the client credentials grant only, with a 300-second token and no token exchange", async () => {
  const { forProvider } = objectOf(await render(flagOn), "Client").spec;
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
      fullScopeAllowed: forProvider.fullScopeAllowed,
      accessTokenLifespan: forProvider.accessTokenLifespan,
    },
    {
      accessType: "CONFIDENTIAL",
      serviceAccountsEnabled: true,
      standardFlowEnabled: false,
      implicitFlowEnabled: false,
      directAccessGrantsEnabled: false,
      oauth2DeviceAuthorizationGrantEnabled: false,
      standardTokenExchangeEnabled: false,
      fullScopeAllowed: false,
      accessTokenLifespan: "300",
    },
  );
});

test("with the flag on the token of the lane has the audience agent-runtime and the suborg factory", async () => {
  const objects = await render(flagOn);
  assert.equal(
    objectOf(objects, "AudienceProtocolMapper").spec.forProvider
      .includedCustomAudience,
    "agent-runtime",
  );
  const suborg = objectOf(objects, "HardcodedClaimProtocolMapper").spec
    .forProvider;
  assert.equal(suborg.claimName, "kore_suborg");
  assert.equal(suborg.claimValue, "factory");
});

test("with the flag on the lane client takes the default scope basic only, and no optional scope", async () => {
  const objects = await render(flagOn);
  assert.deepEqual(
    objectOf(objects, "ClientDefaultScopes").spec.forProvider.defaultScopes,
    ["basic"],
  );
  assert.deepEqual(
    objectOf(objects, "ClientOptionalScopes").spec.forProvider.optionalScopes,
    [],
  );
});

test("with the flag on the platform realm keeps the client login and client login error events for 14 days, and no other event type", async () => {
  const { forProvider } = objectOf(
    await render(flagOn),
    "RealmEvents",
  ).spec;
  assert.equal(forProvider.realmId, "platform");
  assert.equal(forProvider.eventsEnabled, true);
  assert.equal(forProvider.eventsExpiration, fourteenDays);
  assert.deepEqual(forProvider.eventsListeners, ["jboss-logging"]);
  assert.equal(forProvider.adminEventsEnabled, undefined);
  assert.equal(forProvider.adminEventsDetailsEnabled, undefined);
  assert.deepEqual(
    [...(forProvider.enabledEventTypes as string[])].sort(),
    ["CLIENT_LOGIN", "CLIENT_LOGIN_ERROR"],
  );
});

test("with the lane client off and the realm events switch false, the realm events object holds eventsEnabled false", async () => {
  const objects = await render([
    ...flagOn,
    "--set",
    "agentNonprodLaneClient.disabled=true",
    "--set",
    "agentNonprodLaneClient.realmEventsEnabled=false",
  ]);
  assert.equal(
    objectOf(objects, "RealmEvents").spec.forProvider.eventsEnabled,
    false,
  );
});

test("refuses a false realm events switch while the lane client is on, and the message names the order of the two switches", async () => {
  await assert.rejects(
    render([
      ...flagOn,
      "--set",
      "agentNonprodLaneClient.disabled=false",
      "--set",
      "agentNonprodLaneClient.realmEventsEnabled=false",
    ]),
    /agentNonprodLaneClient\.realmEventsEnabled cannot be false while the lane client is on\. First set agentNonprodLaneClient\.disabled to true, then set realmEventsEnabled to false\./,
  );
});

test("with the flag on and no realm events switch set, the realm events object holds eventsEnabled true", async () => {
  const objects = await render(flagOn);
  assert.equal(
    objectOf(objects, "RealmEvents").spec.forProvider.eventsEnabled,
    true,
  );
});

test("with the flag on each object of the lane keeps the orphan rule and is never pruned by a sync", async () => {
  const objects = laneObjects(await render(flagOn));
  assert.equal(objects.length, 6, "the lane renders six objects");
  for (const object of objects) {
    assert.deepEqual(
      object.spec.managementPolicies,
      orphanPolicies,
      `${object.kind} keeps the orphan rule`,
    );
    assert.equal(
      object.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
      `${object.kind} must never be pruned by a sync`,
    );
  }
});

test("the disabled switch renders the lane Client with enabled false and keeps the other five objects", async () => {
  const objects = await render([
    ...flagOn,
    "--set",
    "agentNonprodLaneClient.disabled=true",
  ]);
  assert.equal(laneObjects(objects).length, 6);
  assert.equal(objectOf(objects, "Client").spec.forProvider.enabled, false);
});

test("without the switch the lane Client renders enabled true", async () => {
  const objects = await render([
    ...flagOn,
    "--set",
    "agentNonprodLaneClient.disabled=false",
  ]);
  assert.equal(objectOf(objects, "Client").spec.forProvider.enabled, true);
});

test("with the flag off and the switch true the lane Client still renders disabled, and the realm does not change", async () => {
  const objects = await render([
    "--set",
    "agentNonprodLaneClient.disabled=true",
  ]);
  assert.equal(objectOf(objects, "Client").spec.forProvider.enabled, false);
  assert.deepEqual(
    objects.filter((object) => object.kind === "RealmEvents"),
    [],
  );
});

test("the schema refuses a disabled value that is a string, so the render fails", async () => {
  const root = await findRoot();
  await assert.rejects(
    run("helm", [
      "template",
      "kore-platform-keycloak",
      join(root, "infra/charts/platform-keycloak"),
      "--namespace",
      "keycloak",
      "--set-string",
      "agentNonprodLaneClient.disabled=false",
    ]),
    /at '\/agentNonprodLaneClient\/disabled'/,
  );
});
