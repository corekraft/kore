import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  componentValues,
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
  type Repository,
} from "../../src/config/index.js";

const run = promisify(execFile);
const flag = "lanes-service-client";
const chartPath = "infra/charts/platform-keycloak";
const objectPrefix = "lanes-service";
const subject = "system:serviceaccount:lanes--local:lanes";
const issuer = "https://kubernetes.default.svc.cluster.local";
const alias = "kubernetes-serviceaccounts";
const orphanPolicies = ["Observe", "Create", "Update", "LateInitialize"];
const ownedKinds = [
  "AudienceProtocolMapper",
  "Client",
  "Execution",
  "HardcodedClaimProtocolMapper",
  "KubernetesIdentityProvider",
];

interface Resource {
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    annotations?: Record<string, string>;
  };
  spec: {
    managementPolicies?: string[];
    writeConnectionSecretToRef?: { name: string };
    forProvider: Record<string, unknown>;
    [key: string]: unknown;
  };
}

interface Options {
  flagOn?: boolean;
  values?: Record<string, string>;
}

async function render(name: string, options: Options = {}): Promise<string> {
  const base = await loadRepository(name);
  const repository: Repository =
    options.flagOn === undefined
      ? base
      : {
          ...base,
          environment: {
            ...base.environment,
            features: { ...base.environment.features, [flag]: options.flagOn },
          },
        };
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(repository.root, file),
  ]);
  const sets = Object.entries(options.values ?? {}).flatMap(([key, value]) => [
    "--set-string",
    `${key}=${value}`,
  ]);
  const { stdout } = await run("helm", [
    "template",
    component.name,
    join(repository.root, chartPath),
    "--namespace",
    component.namespace,
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, component.name),
    ...sets,
  ]);
  return stdout;
}

async function resources(
  name: string,
  options: Options = {},
): Promise<Resource[]> {
  return parseAllDocuments(await render(name, options))
    .map((document) => document.toJS() as Resource | null)
    .filter(
      (document): document is Resource =>
        document !== null &&
        document.metadata?.name?.startsWith(objectPrefix) === true,
    );
}

async function onlyOf(
  kind: string,
  options: Options = { flagOn: true },
): Promise<Resource> {
  const matches = (await resources("local", options)).filter(
    (resource) => resource.kind === kind,
  );
  assert.equal(matches.length, 1, `the render holds one ${kind}`);
  return matches[0] as Resource;
}

test("the flag is off in local and in nonprod, and no other overlay declares it", async () => {
  for (const name of ["local", "nonprod"]) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], false, `${name} keeps ${flag} off`);
  }
  for (const name of ["vps", "managed-example", "prod"]) {
    const { environment } = await loadRepository(name);
    assert.equal(
      environment.features?.[flag],
      undefined,
      `${name} does not declare ${flag}`,
    );
  }
});

test("with the flag off, the render names no object of the Lanes service client, so no Client, identity provider or execution reaches a cluster", async () => {
  assert.deepEqual(await resources("local", { flagOn: false }), []);
  assert.deepEqual(await resources("nonprod", { flagOn: false }), []);
});

test("with the flag on, the render names the five objects of the Lanes service client and no other object of that name", async () => {
  assert.deepEqual(
    (await resources("local", { flagOn: true }))
      .map((resource) => resource.kind)
      .sort(),
    ownedKinds,
  );
});

test("the Client takes federated-jwt as its client authenticator, and no client secret", async () => {
  const client = await onlyOf("Client");
  assert.equal(client.metadata.name, objectPrefix);
  assert.equal(client.spec.forProvider.realmId, "platform");
  assert.equal(client.spec.forProvider.clientAuthenticatorType, "federated-jwt");
  assert.equal(client.spec.writeConnectionSecretToRef, undefined);
  assert.equal("clientSecretSecretRef" in client.spec.forProvider, false);
  assert.doesNotMatch(await render("local", { flagOn: true }), /^\s+clientSecret:/m);
});

test("the Client takes the client credentials grant only: no browser flow, no direct grant, no device grant, no token exchange and no full scope", async () => {
  const { forProvider } = (await onlyOf("Client")).spec;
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
    },
  );
});

test("the Client's access token lives 300 seconds", async () => {
  const { forProvider } = (await onlyOf("Client")).spec;
  assert.equal(forProvider.accessTokenLifespan, "300");
});

test("the Client names the identity provider alias and the subject of the Lanes ServiceAccount in its attributes, so Keycloak accepts only that pod's token", async () => {
  const { forProvider } = (await onlyOf("Client")).spec;
  assert.deepEqual(forProvider.extraConfig, {
    "jwt.credential.issuer": alias,
    "jwt.credential.sub": subject,
  });
});

test("the audience mapper puts agent-runtime in the access token only, and in no ID token", async () => {
  const mapper = await onlyOf("AudienceProtocolMapper");
  assert.equal(mapper.spec.forProvider.includedCustomAudience, "agent-runtime");
  assert.equal(mapper.spec.forProvider.addToAccessToken, true);
  assert.equal(mapper.spec.forProvider.addToIdToken, false);
  assert.deepEqual(mapper.spec.forProvider.clientIdRef, { name: objectPrefix });
});

test("the suborg claim puts factory in kore_suborg of the access token only", async () => {
  const mapper = await onlyOf("HardcodedClaimProtocolMapper");
  assert.equal(mapper.spec.forProvider.claimName, "kore_suborg");
  assert.equal(mapper.spec.forProvider.claimValue, "factory");
  assert.equal(mapper.spec.forProvider.addToAccessToken, true);
  assert.equal(mapper.spec.forProvider.addToIdToken, false);
  assert.equal(mapper.spec.forProvider.addToUserinfo, false);
});

test("the Kubernetes identity provider trusts the local issuer, in the realm platform, and is enabled", async () => {
  const provider = await onlyOf("KubernetesIdentityProvider");
  assert.deepEqual(
    {
      alias: provider.spec.forProvider.alias,
      providerId: provider.spec.forProvider.providerId,
      issuer: provider.spec.forProvider.issuer,
      realm: provider.spec.forProvider.realm,
      enabled: provider.spec.forProvider.enabled,
    },
    { alias, providerId: "kubernetes", issuer, realm: "platform", enabled: true },
  );
});

test("the execution puts federated-jwt into the clients flow of the platform realm as an alternative step", async () => {
  const execution = await onlyOf("Execution");
  assert.deepEqual(
    {
      authenticator: execution.spec.forProvider.authenticator,
      parentFlowAlias: execution.spec.forProvider.parentFlowAlias,
      requirement: execution.spec.forProvider.requirement,
      realmId: execution.spec.forProvider.realmId,
    },
    {
      authenticator: "federated-jwt",
      parentFlowAlias: "clients",
      requirement: "ALTERNATIVE",
      realmId: "platform",
    },
  );
});

test("every object keeps the orphan rule and the Prune=false annotation, so a removal from git deletes nothing", async () => {
  for (const resource of await resources("local", { flagOn: true })) {
    assert.deepEqual(
      resource.spec.managementPolicies,
      orphanPolicies,
      `${resource.kind} ${resource.metadata.name} keeps the orphan rule`,
    );
    assert.equal(
      resource.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
      `${resource.kind} ${resource.metadata.name} keeps Prune=false`,
    );
  }
});

test("refuses a client id that is no SPIFFE id, and names the value to set", async () => {
  await assert.rejects(
    render("local", {
      flagOn: true,
      values: { "lanesServiceClient.clientId": "lanes" },
    }),
    /The Lanes service client has no SPIFFE client id\. Set lanesServiceClient\.clientId to spiffe:\/\/cluster\.local\/ns\/<namespace>\/sa\/<serviceaccount>/,
  );
});

test("refuses an empty issuer when the flag is on, and names the value to set", async () => {
  await assert.rejects(
    render("local", {
      flagOn: true,
      values: { "lanesServiceClient.issuer": "" },
    }),
    /The Lanes service client has no issuer\. Set lanesServiceClient\.issuer to the issuer of the cluster's ServiceAccount tokens\./,
  );
});
