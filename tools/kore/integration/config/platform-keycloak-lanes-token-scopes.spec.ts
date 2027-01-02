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

const laneScopes = [
  "read",
  "set-weight",
  "write-request-state",
  "admit",
  "make-claim",
  "order-queue",
  "write-lane-record",
  "read-lane-record",
  "open-lane",
  "accept-work",
  "recommend",
];

const laneFlagOn = ["--set", "features.lanes-token-scopes=true"];

async function render(set: string[] = []): Promise<string> {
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
  return stdout;
}

const withClients = (clients: object[], set: string[] = []): Promise<string> =>
  render([
    ...set,
    "--set-json",
    `agentClients=${JSON.stringify({ enabled: true, clients })}`,
  ]);

interface RenderedObject {
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: {
    managementPolicies?: string[];
    forProvider: Record<string, unknown>;
  };
}

const objectsOf = (rendered: string, kind: string): RenderedObject[] =>
  parseAllDocuments(rendered)
    .map((document) => document.toJS() as RenderedObject | null)
    .filter((object): object is RenderedObject => object?.kind === kind);

const referencedName = (forProvider: Record<string, unknown>): unknown =>
  (forProvider.clientIdRef as { name: unknown }).name;

const laneClient = {
  name: "agent-lanes-undercurrent",
  clientId: "spiffe://kore.test/ns/lanes--nonprod/sa/undercurrent",
  credential: "client-secret",
  displayName: "Undercurrent lanes",
  audience: "lanes",
  suborg: "factory",
  product: "undercurrent",
  scopes: ["read", "write-lane-record"],
};

const reviewerClient = {
  name: "agent-lanes-reviewer",
  clientId: "spiffe://kore.test/ns/lanes--nonprod/sa/reviewer",
  credential: "client-secret",
  displayName: "Reviewer lanes",
  audience: "lanes",
  suborg: "factory",
  scopes: ["recommend"],
};

const billing = {
  name: "agent-nonprod-billing",
  clientId: "spiffe://kore.test/ns/agents--nonprod/sa/billing",
  credential: "client-secret",
  displayName: "Billing agent",
};

test("with the flag off the render holds no Lanes scope", async () => {
  assert.deepEqual(objectsOf(await render(), "ClientScope"), []);
});

test("with the flag on the realm declares the scope open-lane once, in the platform realm", async () => {
  const scopes = objectsOf(await render(laneFlagOn), "ClientScope");
  assert.deepEqual(
    scopes
      .filter((scope) => scope.spec.forProvider.name === "open-lane")
      .map((scope) => scope.spec.forProvider.realmId),
    ["platform"],
  );
});

test("with the flag on the render holds one ClientScope in the platform realm for each Lanes scope, open-lane included", async () => {
  const scopes = objectsOf(await render(laneFlagOn), "ClientScope");
  assert.deepEqual(
    scopes
      .map((scope) => String(scope.spec.forProvider.name))
      .sort((a, b) => a.localeCompare(b)),
    [...laneScopes].sort((a, b) => a.localeCompare(b)),
  );
  for (const scope of scopes) {
    assert.equal(scope.spec.forProvider.realmId, "platform");
    assert.deepEqual(scope.spec.managementPolicies, [
      "Observe",
      "Create",
      "Update",
      "LateInitialize",
    ]);
    assert.equal(
      scope.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
    );
  }
});

test("a lanes client renders the lanes audience, a five-minute token that holds no full scope, and cannot act for a person", async () => {
  const rendered = await withClients([laneClient]);
  const [client] = objectsOf(rendered, "Client");
  assert.equal(client!.spec.forProvider.fullScopeAllowed, false);
  assert.equal(client!.spec.forProvider.accessTokenLifespan, "300");
  assert.equal(client!.spec.forProvider.standardTokenExchangeEnabled, false);
  const [audience] = objectsOf(rendered, "AudienceProtocolMapper");
  assert.equal(audience!.spec.forProvider.includedCustomAudience, "lanes");
});

test("a lanes client with a product renders one kore_product claim that holds that one product, set by the declaration", async () => {
  const claims = objectsOf(
    await withClients([laneClient]),
    "HardcodedClaimProtocolMapper",
  ).filter((mapper) => mapper.spec.forProvider.claimName === "kore_product");
  assert.deepEqual(
    claims.map((mapper) => ({
      clientIdRef: referencedName(mapper.spec.forProvider),
      claimValue: mapper.spec.forProvider.claimValue,
      claimValueType: mapper.spec.forProvider.claimValueType,
      addToAccessToken: mapper.spec.forProvider.addToAccessToken,
      addToIdToken: mapper.spec.forProvider.addToIdToken,
      addToUserinfo: mapper.spec.forProvider.addToUserinfo,
    })),
    [
      {
        clientIdRef: "agent-lanes-undercurrent",
        claimValue: "undercurrent",
        claimValueType: "String",
        addToAccessToken: true,
        addToIdToken: false,
        addToUserinfo: false,
      },
    ],
  );
});

test("a lanes client with no product renders no kore_product claim", async () => {
  const claims = objectsOf(
    await withClients([{ ...laneClient, product: undefined }]),
    "HardcodedClaimProtocolMapper",
  ).filter((mapper) => mapper.spec.forProvider.claimName === "kore_product");
  assert.deepEqual(claims, []);
});

test("with the flag on a reviewer client gets recommend as its only optional scope", async () => {
  const on = objectsOf(
    await withClients([reviewerClient], laneFlagOn),
    "ClientOptionalScopes",
  );
  assert.deepEqual(on[0]!.spec.forProvider.optionalScopes, ["recommend"]);
});

test("with the flag on a lanes client gets its named scopes as optional scopes, and with the flag off none", async () => {
  const on = objectsOf(
    await withClients([laneClient], laneFlagOn),
    "ClientOptionalScopes",
  );
  assert.equal(on.length, 1);
  assert.deepEqual(on[0]!.spec.forProvider.optionalScopes, [
    "read",
    "write-lane-record",
  ]);
  assert.equal(referencedName(on[0]!.spec.forProvider), laneClient.name);
  assert.deepEqual(
    objectsOf(await withClients([laneClient]), "ClientOptionalScopes"),
    [],
  );
});

test("refuses an unknown audience and names both audiences the chart maps", async () => {
  await assert.rejects(
    withClients([{ ...laneClient, audience: "account" }]),
    /Set audience to agent-runtime or lanes, the audiences an agent client takes/,
  );
});

test("fails the render for a scope outside the Lanes list, and names the scope", async () => {
  await assert.rejects(
    withClients([{ ...laneClient, scopes: ["read", "delete-all"] }]),
    /The agent client "agent-lanes-undercurrent" names the scope "delete-all", which is not a Lanes scope. Use one of read, set-weight/,
  );
});

test("fails the render for an agent client that names open-lane, and says only the owner holds it", async () => {
  await assert.rejects(
    withClients([{ ...laneClient, scopes: ["read", "open-lane"] }], laneFlagOn),
    /The agent client "agent-lanes-undercurrent" names the scope "open-lane", which only the owner holds. Remove open-lane from scopes. An agent uses it only through token exchange, with a token that the owner gave it./,
  );
});

test("fails the render for a test client that names open-lane with the flag off, so the refusal holds on and off", async () => {
  await assert.rejects(
    withClients([
      {
        name: "test-lanes-session",
        clientId: "spiffe://cluster.local/ns/keycloak/sa/test-lanes-session",
        credential: "federated-jwt",
        displayName: "Test client for a Lanes session",
        audience: "lanes",
        suborg: "factory",
        product: "lanes",
        scopes: ["read", "open-lane"],
      },
    ], ["--set", "allowTestClients=true", "--set", "lanesServiceClient.issuer=https://kubernetes.default.svc.cluster.local"]),
    /The agent client "test-lanes-session" names the scope "open-lane", which only the owner holds/,
  );
});

test("the scope refusal lists the Lanes scopes an agent may name, and leaves open-lane out", async () => {
  await assert.rejects(
    withClients([{ ...laneClient, scopes: ["read", "delete-all"] }]),
    /Use one of read, set-weight, write-request-state, admit, make-claim, order-queue, write-lane-record, read-lane-record, accept-work, recommend\./,
  );
});

test("fails the render for a lanes client that names no scope, and names the audience", async () => {
  await assert.rejects(
    withClients([{ ...laneClient, scopes: [] }]),
    /The agent client "agent-lanes-undercurrent" names the audience "lanes" but no scopes\. Name the Lanes scopes the client takes in scopes\. Use one of read, set-weight, write-request-state, admit, make-claim, order-queue, write-lane-record, read-lane-record, accept-work, recommend\./,
  );
});

test("fails the render for scopes on a client with the audience agent-runtime", async () => {
  await assert.rejects(
    withClients([
      { ...billing, audience: "agent-runtime", suborg: "factory", scopes: ["read"] },
    ]),
    /The agent client "agent-nonprod-billing" names scopes, which need the audience lanes/,
  );
});

test("fails the render for a product on a client with the audience agent-runtime, and names the product", async () => {
  await assert.rejects(
    withClients([
      {
        ...billing,
        audience: "agent-runtime",
        suborg: "factory",
        product: "undercurrent",
      },
    ]),
    /The agent client "agent-nonprod-billing" names the product "undercurrent", which needs the audience lanes/,
  );
});

test("fails the render for a product on a client with no audience, and names the product", async () => {
  await assert.rejects(
    withClients([{ ...billing, product: "undercurrent" }]),
    /The agent client "agent-nonprod-billing" names the product "undercurrent", which needs the audience lanes/,
  );
});

test("fails the render for a product that is not a slug, and names the product", async () => {
  await assert.rejects(
    withClients([{ ...laneClient, product: "Under_Current" }]),
    /The agent client "agent-lanes-undercurrent" names the product "Under_Current", which is not a product slug/,
  );
});
