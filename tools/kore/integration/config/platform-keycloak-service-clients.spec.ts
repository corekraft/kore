import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  componentValues,
  featureHelmArgs,
  findRoot,
  flagEntry,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);
const alias = "kubernetes-serviceaccounts";
const issuer = "https://kubernetes.default.svc.cluster.local";
const orphan = ["Observe", "Create", "Update", "LateInitialize"];
const agentFlag = "agent-runtime-service-client";
const providerFlag = "credential-provider-service-client";
const agentClientId = "spiffe://cluster.local/ns/agent-runtime--nonprod/sa/agent-runtime";
const agentSubject = "system:serviceaccount:agent-runtime--nonprod:agent-runtime";
const providerClientId = "spiffe://cluster.local/ns/kore-credential-provider/sa/credential-provider";
const providerSubject = "system:serviceaccount:kore-credential-provider:credential-provider";
const agentPrefix = "agent-runtime-service";
const providerPrefix = "credential-provider-service";
const environments = ["local", "nonprod", "vps", "managed-example", "prod"];

const mainHashes: Record<string, string> = {
  "local:default": "3a890cdf16d26e9c935cafd70f8e99f5bdf39c951ae365c2b5aae27e5ced781c",
  "nonprod:default": "0515a7ec5981ff3c95d99a1181806b6bd0fa7a9fda120523c64749f37acd9e81",
  "vps:default": "3ca5b62479244e4e4eff8243f87ac4a97037f1e998465f06f371b6a09327d591",
  "managed-example:default": "a6d8b3fc0ce4e60d80f41b0542d774762380b200b6ede05f8577b139cb02a0ac",
  "prod:default": "6f50fe1ca16cc511810fc9a4fd742c0dbc3b46fbd25c9e207c852f558959edfc",
  "local:lanes-on": "6bd6e727cc246e145c36be63ff3a3fd9265680d36c02fa09f0346b39fabed17c",
};

type Values = Record<string, string | boolean>;

interface Resource {
  kind: string;
  apiVersion?: string;
  metadata: { name: string; namespace?: string; annotations?: Record<string, string> };
  spec: { managementPolicies?: string[]; writeConnectionSecretToRef?: unknown; forProvider: Record<string, unknown> };
}

async function render(
  name: string,
  overrides: Record<string, boolean> = {},
  values: Values = {},
): Promise<string> {
  const base = await loadRepository(name);
  const repository = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...overrides },
    },
  };
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(repository.root, file),
  ]);
  const sets = Object.entries(values).flatMap(([key, value]) =>
    typeof value === "boolean"
      ? ["--set", `${key}=${value}`]
      : ["--set-string", `${key}=${value}`],
  );
  const { stdout } = await run("helm", [
    "template",
    component.name,
    join(repository.root, "infra/charts/platform-keycloak"),
    "--namespace",
    component.namespace,
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, component.name),
    ...sets,
  ]);
  return stdout;
}

function documents(rendered: string): Resource[] {
  return parseAllDocuments(rendered)
    .map((document) => document.toJS() as Resource | null)
    .filter((document): document is Resource => document !== null);
}

function owned(rendered: string, prefix: string): Resource[] {
  return documents(rendered).filter(
    (resource) =>
      resource.metadata?.name === prefix ||
      resource.metadata?.name?.startsWith(`${prefix}-`) === true,
  );
}

function clientOf(rendered: string, prefix: string): Resource {
  const matches = owned(rendered, prefix).filter(
    (resource) => resource.kind === "Client",
  );
  assert.equal(matches.length, 1, `the render holds one ${prefix} Client`);
  return matches[0] as Resource;
}

function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

test.each([agentFlag, providerFlag])(
  "%s is declared in the flag catalog as an off feature with its owner and criterion, and is off in every environment file",
  async (flag) => {
    const { flags } = await loadRepository("local");
    const entry = flagEntry(flags, flag) as
      | {
          kind?: string;
          applies?: string[];
          owner?: string;
          default?: boolean;
          criterion?: string;
        }
      | undefined;
    assert.equal(entry?.kind, "feature");
    assert.deepEqual(entry?.applies, ["local", "vps", "managed-example", "nonprod", "prod"]);
    assert.equal(entry?.default, false);
    assert.equal(entry?.owner, "identity-lead");
    assert.equal(typeof entry?.criterion, "string");
    assert.ok((entry?.criterion ?? "").trim() !== "");
    for (const name of environments) {
      const { environment } = await loadRepository(name);
      assert.equal(
        environment.features?.[flag],
        false,
        `${name} keeps ${flag} off`,
      );
    }
  },
);

test("the flags schema allows the catalog's owner, default and criterion fields", async () => {
  const schema = JSON.parse(
    await readFile(
      join(await findRoot(), "infra/catalog/schemas/flags.schema.json"),
      "utf8",
    ),
  ) as {
    properties: {
      flags: {
        items: {
          properties: Record<string, { type: string }>;
          additionalProperties: boolean;
        };
      };
    };
  };
  const items = schema.properties.flags.items;
  assert.equal(items.properties.owner?.type, "string");
  assert.equal(items.properties.default?.type, "boolean");
  assert.equal(items.properties.criterion?.type, "string");
  assert.equal(items.additionalProperties, false);
});

test("with both flags off every environment renders byte-identical to main", async () => {
  for (const name of environments) {
    assert.equal(
      sha256(await render(name)),
      mainHashes[`${name}:default`],
      `${name} matches main`,
    );
  }
});

test("with the Lanes service client flag on the Lanes render stays byte-identical to main", async () => {
  assert.equal(
    sha256(await render("local", { "lanes-service-client": true })),
    mainHashes["local:lanes-on"],
  );
});

test.each([
  [agentFlag, agentPrefix, agentClientId],
  [providerFlag, providerPrefix, providerClientId],
])(
  "with %s on the render has its client with its exact client id and enabled, and no client secret or secret",
  async (flag, prefix, clientId) => {
    const rendered = await render("local", { [flag]: true });
    const client = clientOf(rendered, prefix);
    assert.equal(client.metadata.namespace, "keycloak");
    assert.equal(client.spec.forProvider.realmId, "platform");
    assert.equal(client.spec.forProvider.clientId, clientId);
    assert.equal(client.spec.forProvider.enabled, true);
    assert.equal(client.spec.forProvider.clientAuthenticatorType, "federated-jwt");
    assert.equal(client.spec.writeConnectionSecretToRef, undefined);
    assert.equal("clientSecretSecretRef" in client.spec.forProvider, false);
    assert.doesNotMatch(rendered, /^\s+clientSecret:/m);
    assert.deepEqual(
      owned(rendered, prefix)
        .filter((resource) => resource.kind === "Secret" || resource.kind === "ExternalSecret")
        .map((resource) => resource.metadata.name),
      [],
    );
  },
);

test.each([
  [agentFlag, agentPrefix, agentSubject, agentClientId],
  [providerFlag, providerPrefix, providerSubject, providerClientId],
])(
  "with %s on the client names the exact subject and audience grants",
  async (flag, prefix, subject, clientId) => {
    const rendered = await render("local", { [flag]: true });
    const client = clientOf(rendered, prefix);
    assert.equal(client.spec.forProvider.clientId, clientId);
    assert.deepEqual(client.spec.forProvider.extraConfig, {
      "jwt.credential.issuer": alias,
      "jwt.credential.sub": subject,
    });
    const mappers = owned(rendered, prefix).filter(
      (resource) => resource.kind === "AudienceProtocolMapper",
    );
    assert.equal(mappers.length, 1);
    assert.deepEqual(
      {
        audience: mappers[0]?.spec.forProvider.includedCustomAudience,
        access: mappers[0]?.spec.forProvider.addToAccessToken,
        id: mappers[0]?.spec.forProvider.addToIdToken,
        client: mappers[0]?.spec.forProvider.clientIdRef,
      },
      {
        audience: "grants",
        access: true,
        id: false,
        client: { name: prefix },
      },
    );
  },
);

test.each([
  [agentFlag, agentPrefix],
  [providerFlag, providerPrefix],
])(
  "with %s on the client takes client credentials only, with a 300-second access token",
  async (flag, prefix) => {
    const { forProvider } = clientOf(await render("local", { [flag]: true }), prefix).spec;
    assert.deepEqual(
      {
        accessType: forProvider.accessType,
        serviceAccountsEnabled: forProvider.serviceAccountsEnabled,
        standardFlowEnabled: forProvider.standardFlowEnabled,
        implicitFlowEnabled: forProvider.implicitFlowEnabled,
        directAccessGrantsEnabled: forProvider.directAccessGrantsEnabled,
        oauth2DeviceAuthorizationGrantEnabled: forProvider.oauth2DeviceAuthorizationGrantEnabled,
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
  },
);

test("the agent runtime client renders the claim kore_suborg acme from the chart value, and the provider renders no kore_suborg claim", async () => {
  const agentRender = await render("local", { [agentFlag]: true });
  const agentClaims = owned(agentRender, agentPrefix).filter(
    (resource) => resource.kind === "HardcodedClaimProtocolMapper",
  );
  assert.equal(agentClaims.length, 1);
  assert.deepEqual(
    {
      claim: agentClaims[0]?.spec.forProvider.claimName,
      value: agentClaims[0]?.spec.forProvider.claimValue,
      access: agentClaims[0]?.spec.forProvider.addToAccessToken,
      id: agentClaims[0]?.spec.forProvider.addToIdToken,
      userinfo: agentClaims[0]?.spec.forProvider.addToUserinfo,
      client: agentClaims[0]?.spec.forProvider.clientIdRef,
    },
    {
      claim: "kore_suborg",
      value: "acme",
      access: true,
      id: false,
      userinfo: false,
      client: { name: agentPrefix },
    },
  );
  const changed = await render(
    "local",
    { [agentFlag]: true },
    { "agentRuntimeServiceClient.suborg": "factory" },
  );
  assert.equal(
    owned(changed, agentPrefix).find(
      (resource) => resource.kind === "HardcodedClaimProtocolMapper",
    )?.spec.forProvider.claimValue,
    "factory",
  );
  const providerRender = await render("local", { [providerFlag]: true });
  assert.deepEqual(
    owned(providerRender, providerPrefix)
      .filter((resource) => resource.kind === "HardcodedClaimProtocolMapper")
      .map((resource) => resource.spec.forProvider.claimName),
    [],
  );
});

test.each([
  [agentFlag, agentPrefix, agentSubject],
  [providerFlag, providerPrefix, providerSubject],
])(
  "with %s on a Kubernetes identity provider trusts the local issuer, and every object keeps the orphan rule and Prune=false",
  async (flag, prefix, _subject) => {
    const rendered = await render("local", { [flag]: true });
    const providers = documents(rendered).filter(
      (resource) => resource.kind === "KubernetesIdentityProvider" && resource.spec.forProvider.alias === alias,
    );
    assert.equal(providers.length, 1);
    assert.deepEqual(
      {
        realm: providers[0]?.spec.forProvider.realm,
        providerId: providers[0]?.spec.forProvider.providerId,
        issuer: providers[0]?.spec.forProvider.issuer,
        enabled: providers[0]?.spec.forProvider.enabled,
      },
      {
        realm: "platform",
        providerId: "kubernetes",
        issuer,
        enabled: true,
      },
    );
    for (const resource of owned(rendered, prefix)) {
      assert.deepEqual(resource.spec.managementPolicies, orphan);
      assert.equal(
        resource.metadata.annotations?.["argocd.argoproj.io/sync-options"],
        "Prune=false",
      );
    }
  },
);

test("with both new flags on the render holds both clients and one Kubernetes identity provider with the local issuer", async () => {
  const rendered = await render("local", {
    [agentFlag]: true,
    [providerFlag]: true,
  });
  assert.equal(clientOf(rendered, agentPrefix).spec.forProvider.clientId, agentClientId);
  assert.equal(clientOf(rendered, providerPrefix).spec.forProvider.clientId, providerClientId);
  const providers = documents(rendered).filter(
    (resource) => resource.kind === "KubernetesIdentityProvider" && resource.spec.forProvider.alias === alias,
  );
  assert.equal(providers.length, 1);
  assert.equal(providers[0]?.spec.forProvider.issuer, issuer);
});
