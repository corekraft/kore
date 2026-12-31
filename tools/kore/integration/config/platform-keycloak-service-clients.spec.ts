import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  componentValues,
  featureHelmArgs,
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

test.each([agentFlag, providerFlag])(
  "%s is declared in the flag catalog like lanes-service-client and is off in local and nonprod with no key elsewhere",
  async (flag) => {
    const { flags } = await loadRepository("local");
    assert.deepEqual(flagEntry(flags, flag), {
      name: flag,
      kind: "feature",
      applies: ["local", "nonprod"],
    });
    for (const name of environments) {
      const { environment } = await loadRepository(name);
      if (name === "local" || name === "nonprod") {
        assert.equal(
          environment.features?.[flag],
          false,
          `${name} keeps ${flag} off`,
        );
      } else {
        assert.equal(
          Object.prototype.hasOwnProperty.call(environment.features ?? {}, flag),
          false,
          `${name} keeps no key ${flag}`,
        );
      }
    }
  },
);

test("with both flags off no object of the two clients renders", async () => {
  for (const name of environments) {
    const rendered = await render(name);
    assert.deepEqual(owned(rendered, agentPrefix), [], `${name} renders no ${agentPrefix} object`);
    assert.deepEqual(
      owned(rendered, providerPrefix),
      [],
      `${name} renders no ${providerPrefix} object`,
    );
  }
});

test("the Lanes objects stay the same with the new flags on or off", async () => {
  const isNewClientObject = (resource: Resource): boolean =>
    resource.metadata.name === agentPrefix ||
    resource.metadata.name?.startsWith(`${agentPrefix}-`) === true ||
    resource.metadata.name === providerPrefix ||
    resource.metadata.name?.startsWith(`${providerPrefix}-`) === true;
  const off = await render("local", { "lanes-service-client": true });
  const on = await render("local", {
    "lanes-service-client": true,
    [agentFlag]: true,
    [providerFlag]: true,
  });
  assert.deepEqual(
    documents(on).filter((resource) => !isNewClientObject(resource)),
    documents(off),
    "the Lanes render holds the same objects with the new template's flags on as with them off",
  );
});

const providerSwitches = [
  "lanes-service-client",
  "lanes-token-scopes",
  agentFlag,
  providerFlag,
];
const providerCombinations = Array.from(
  { length: 1 << providerSwitches.length },
  (_, mask) => {
    const overrides = Object.fromEntries(
      providerSwitches.map((name, index) => [
        name,
        (mask & (1 << index)) !== 0,
      ]),
    ) as Record<string, boolean>;
    const label =
      providerSwitches
        .filter((_, index) => (mask & (1 << index)) !== 0)
        .join(", ") || "all off";
    return [label, overrides] as const;
  },
);

test.each(providerCombinations)(
  "with %s the render holds one Kubernetes identity provider or none, always named lanes-service-kubernetes with the cluster issuer",
  async (_label, overrides) => {
    const rendered = await render("local", overrides);
    const providers = documents(rendered).filter(
      (resource) => resource.kind === "KubernetesIdentityProvider",
    );
    if (Object.values(overrides).every((on) => !on)) {
      assert.deepEqual(
        providers,
        [],
        "with all four switches off the render holds no Kubernetes identity provider",
      );
      return;
    }
    assert.equal(providers.length, 1);
    const provider = providers[0] as Resource;
    assert.equal(provider.metadata.name, "lanes-service-kubernetes");
    assert.equal(provider.spec.forProvider.realm, "platform");
    assert.equal(provider.spec.forProvider.alias, alias);
    assert.equal(provider.spec.forProvider.issuer, issuer);
    assert.deepEqual(provider.spec.managementPolicies, orphan);
    assert.equal(
      provider.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
    );
  },
);

test("the Kubernetes identity provider takes its issuer from lanesServiceClient.issuer", async () => {
  const clusterIssuer = "https://issuer.example.test";
  for (const overrides of [
    { [agentFlag]: true },
    { [providerFlag]: true },
    { [agentFlag]: true, [providerFlag]: true },
  ]) {
    const rendered = await render("local", overrides, {
      "lanesServiceClient.issuer": clusterIssuer,
    });
    const providers = documents(rendered).filter(
      (resource) => resource.kind === "KubernetesIdentityProvider",
    );
    assert.equal(providers.length, 1);
    assert.equal(providers[0]?.spec.forProvider.issuer, clusterIssuer);
  }
});

test.each([
  [agentFlag, "agent-runtime"],
  [providerFlag, "credential-provider"],
])(
  "with %s on and an empty lanesServiceClient.issuer the render fails and names lanesServiceClient.issuer",
  async (flag, name) => {
    await assert.rejects(
      render("local", { [flag]: true }, { "lanesServiceClient.issuer": "" }),
      new RegExp(
        `The ${name} service client has no issuer\. Set lanesServiceClient\.issuer`,
      ),
    );
  },
);

test("with the agent runtime flag on an empty client id fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [agentFlag]: true }, { "agentRuntimeServiceClient.clientId": "" }),
    /The agent-runtime service client has no SPIFFE client id\. Set agentRuntimeServiceClient\.clientId /,
  );
});

test("with the agent runtime flag on a client id that is not a SPIFFE identity fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [agentFlag]: true }, { "agentRuntimeServiceClient.clientId": "not-a-spiffe-id" }),
    /The agent-runtime service client has no SPIFFE client id\. Set agentRuntimeServiceClient\.clientId /,
  );
});

test("with the agent runtime flag on an empty suborg fails the render naming the suborg setting", async () => {
  await assert.rejects(
    render("local", { [agentFlag]: true }, { "agentRuntimeServiceClient.suborg": "" }),
    /The agent-runtime service client has no suborg\. Set agentRuntimeServiceClient\.suborg /,
  );
});

test("with the credential provider flag on an empty client id fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [providerFlag]: true }, { "credentialProviderServiceClient.clientId": "" }),
    /The credential-provider service client has no SPIFFE client id\. Set credentialProviderServiceClient\.clientId /,
  );
});

test("with the credential provider flag on a client id that is not a SPIFFE identity fails the render naming the client id setting", async () => {
  await assert.rejects(
    render("local", { [providerFlag]: true }, {
      "credentialProviderServiceClient.clientId": "not-a-spiffe-id",
    }),
    /The credential-provider service client has no SPIFFE client id\. Set credentialProviderServiceClient\.clientId /,
  );
});

test.each([
  [agentFlag, agentPrefix, "agentRuntimeServiceClient", "agent-runtime-service", "Agent runtime service", agentClientId],
  [
    providerFlag,
    providerPrefix,
    "credentialProviderServiceClient",
    "credential-provider-service",
    "Credential provider service",
    providerClientId,
  ],
])(
  "with %s disabled true, its Client renders with enabled false and the same names with the flag off or on",
  async (flag, prefix, valuesKey, clientName, displayName, clientId) => {
    for (const flagOn of [false, true]) {
      const rendered = await render("local", { [flag]: flagOn }, {
        [`${valuesKey}.disabled`]: true,
      });
      const client = clientOf(rendered, prefix);
      assert.equal(client.metadata.name, clientName);
      assert.equal(client.metadata.namespace, "keycloak");
      assert.equal(client.spec.forProvider.name, displayName);
      assert.equal(client.spec.forProvider.clientId, clientId);
      assert.equal(client.spec.forProvider.enabled, false);
    }
  },
);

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
    assert.equal(providers[0]?.metadata.name, "lanes-service-kubernetes");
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
  assert.equal(providers[0]?.metadata.name, "lanes-service-kubernetes");
  assert.equal(providers[0]?.spec.forProvider.issuer, issuer);
});
