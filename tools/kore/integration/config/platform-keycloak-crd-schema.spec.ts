import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";
import { localId } from "./agent-runtime-operator-client-support.js";
import {
  fixturePath,
  isManaged,
  isProviderObject,
  loadFixture,
  type ManagedObject,
  orphanProblems,
  packageProblems,
  pinPath,
  pinnedPackage,
  requireProperty,
  schemaProblems,
  specSchema,
  valueProblems,
} from "./platform-keycloak-crd-schema-support.js";

const run = promisify(execFile);
const clientGroup = "openidclient.keycloak.m.crossplane.io";

const agentClients = {
  enabled: true,
  clients: [
    {
      name: "agent-nonprod-billing",
      clientId: "spiffe://kore.test/ns/agents--nonprod/sa/billing",
      credential: "client-secret",
      displayName: "Billing agent",
      audience: "agent-runtime",
      suborg: "factory",
    },
    {
      name: "agent-nonprod-reports",
      clientId: "spiffe://kore.test/ns/agents--nonprod/sa/reports",
      credential: "client-secret",
      displayName: "Reports agent",
    },
  ],
};

const everyClientOn = [
  "--set",
  "cliClient.enabled=true",
  "--set",
  "flagServiceClients.enabled=true",
  "--set-json",
  `agentClients=${JSON.stringify(agentClients)}`,
  "--set",
  "features.agent-runtime-operator-client=true",
  "--set-string",
  `agentRuntimeOperatorClient.clientId=${localId}`,
  "--set",
  "features.agent-runtime-owner-client=true",
];

const expectedManagedObjects = [
  "Client agent-nonprod-billing",
  "AudienceProtocolMapper agent-nonprod-billing-audience",
  "HardcodedClaimProtocolMapper agent-nonprod-billing-suborg",
  "Client agent-nonprod-reports",
  "Client agent-runtime-operator",
  "AudienceProtocolMapper agent-runtime-operator-audience",
  "HardcodedClaimProtocolMapper agent-runtime-operator-suborg",
  "ClientDefaultScopes agent-runtime-operator-default-scopes",
  "ClientOptionalScopes agent-runtime-operator-optional-scopes",
  "Client kore-terminal",
  "AudienceProtocolMapper kore-terminal-audience",
  "ClientDefaultScopes kore-terminal-default-scopes",
  "ClientOptionalScopes kore-terminal-optional-scopes",
  "Client kore-cli",
  "Client flags-platform-agent",
  "Client flags-lane-agent",
  "Client flags-hold-mirror",
  "Client flags-cli",
];

async function render(set: string[]): Promise<ManagedObject[]> {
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
    .map((document) => document.toJSON() as ManagedObject | null)
    .filter((object): object is ManagedObject => object !== null);
}

let everyClientRender: Promise<ManagedObject[]> | undefined;
const renderEveryClient = (): Promise<ManagedObject[]> =>
  (everyClientRender ??= render(everyClientOn));

test("the schema fixture names the package that the environment pins, so a pin change without new schemas fails", async () => {
  assert.deepEqual(
    packageProblems(await loadFixture(), await pinnedPackage()),
    [],
  );
});

test("a fixture that names another package fails the pin check and names both packages", async () => {
  const pinned = await pinnedPackage();
  const other = "xpkg.upbound.io/crossplane-contrib/provider-keycloak:v3.3.0";
  assert.deepEqual(
    packageProblems({ package: other, customResourceDefinitions: [] }, pinned),
    [
      `${fixturePath} names the package ${JSON.stringify(other)}, but ${pinPath} pins ${JSON.stringify(pinned)}. Regenerate the fixture from the pinned package.`,
    ],
  );
});

test("every object of the render with each client on matches the schema of the pinned package", async () => {
  const fixture = await loadFixture();
  const objects = await renderEveryClient();
  assert.deepEqual(
    objects
      .filter((object) => isProviderObject(object, fixture))
      .flatMap((object) => schemaProblems(object, fixture)),
    [],
  );
});

test("the render with each client on holds the managed objects of the five clients", async () => {
  const names = (await renderEveryClient())
    .filter(isManaged)
    .map((object) => `${object.kind} ${object.metadata.name}`)
    .sort();
  assert.deepEqual(names, [...expectedManagedObjects].sort());
});

test("the schema check refuses a spec field that the kind does not have, and names the field", async () => {
  const spec = specSchema(
    await loadFixture(),
    clientGroup,
    "Client",
    "v1alpha1",
  );
  assert.deepEqual(
    valueProblems(
      { forProvider: {}, deletionPolicy: "Orphan" },
      spec,
      "Client kore-cli.spec",
    ),
    [
      "Client kore-cli.spec.deletionPolicy is not a field that the schema names. Remove it, or use one of: forProvider, initProvider, managementPolicies, providerConfigRef, writeConnectionSecretToRef.",
    ],
  );
});

test("the schema check refuses a value outside an enum, and lists the values the enum allows", async () => {
  const spec = specSchema(
    await loadFixture(),
    clientGroup,
    "Client",
    "v1alpha1",
  );
  assert.deepEqual(
    valueProblems(
      ["Observe", "Destroy"],
      requireProperty(spec, "managementPolicies"),
      "Client kore-cli.spec.managementPolicies",
    ),
    [
      'Client kore-cli.spec.managementPolicies[1] is "Destroy". Use one of "Observe", "Create", "Update", "Delete", "LateInitialize", "*", the values the schema allows.',
    ],
  );
});

test("each managed object keeps the orphan rule: its managementPolicies name neither Delete nor *", async () => {
  const problems = (await renderEveryClient())
    .filter(isManaged)
    .flatMap(orphanProblems);
  assert.deepEqual(problems, []);
});
