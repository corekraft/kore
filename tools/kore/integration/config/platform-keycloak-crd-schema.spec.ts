import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { parse, parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";
import { localId } from "./agent-runtime-operator-client-support.js";

const run = promisify(execFile);
const fixturePath =
  "tools/kore/integration/config/keycloak-provider-crds.jsonl";
const pinPath = "infra/environments/common/values/keycloak-provider.yaml";
const clientGroup = "openidclient.keycloak.m.crossplane.io";
const orphanPolicies = ["Observe", "Create", "Update", "LateInitialize"];
const testClientNames = [
  "made-up-secrets-api-client",
  "made-up-secrets-api-client-2",
];

interface Schema {
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
  "x-kubernetes-preserve-unknown-fields"?: boolean;
}

interface Definition {
  group: string;
  kind: string;
  versions: { name: string; openAPIV3Schema: Schema }[];
}

interface Fixture {
  package: string | undefined;
  definitions: Definition[];
}

interface ManagedObject {
  apiVersion: string;
  kind: string;
  metadata: { name: string };
  spec?: Record<string, unknown>;
}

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
    {
      name: "agent-lanes-undercurrent",
      clientId: "spiffe://kore.test/ns/lanes--nonprod/sa/undercurrent",
      credential: "client-secret",
      displayName: "Undercurrent lanes",
      audience: "lanes",
      suborg: "factory",
      product: "undercurrent",
      scopes: ["read", "write-lane-record"],
    },
  ],
};

const everyClientOn = [
  "--set",
  "features.lanes-token-scopes=true",
  "--set",
  "features.lanes-service-client=true",
  "--set-string",
  "lanesServiceClient.clientId=spiffe://cluster.local/ns/lanes--local/sa/lanes",
  "--set-string",
  "lanesServiceClient.issuer=https://kubernetes.default.svc.cluster.local",
  "--set-string",
  "lanesServiceClient.suborg=factory",
  "--set",
  "features.agent-runtime-service-client=true",
  "--set-string",
  "agentRuntimeServiceClient.clientId=spiffe://cluster.local/ns/agent-runtime--nonprod/sa/agent-runtime",
  "--set-string",
  "agentRuntimeServiceClient.issuer=https://kubernetes.default.svc.cluster.local",
  "--set-string",
  "agentRuntimeServiceClient.suborg=acme",
  "--set",
  "features.credential-provider-service-client=true",
  "--set-string",
  "credentialProviderServiceClient.clientId=spiffe://cluster.local/ns/kore-credential-provider/sa/credential-provider",
  "--set-string",
  "credentialProviderServiceClient.issuer=https://kubernetes.default.svc.cluster.local",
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
  "--set",
  "secretsApiTestClient.enabled=true",
  "--set-string",
  "secretsApiTestClient.secretStore=test-clients-store",
];

async function render(): Promise<ManagedObject[]> {
  const root = await findRoot();
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...everyClientOn,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJSON() as ManagedObject | null)
    .filter((object): object is ManagedObject => object !== null);
}

let everyClientRender: Promise<ManagedObject[]> | undefined;
const renderEveryClient = (): Promise<ManagedObject[]> =>
  (everyClientRender ??= render());

async function loadFixture(): Promise<Fixture> {
  const root = await findRoot();
  const lines = readFileSync(join(root, fixturePath), "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Definition & { package?: string });
  const [header, ...definitions] = lines;
  return { package: header?.package, definitions };
}

async function pinnedPackage(): Promise<string> {
  const root = await findRoot();
  const pin = parse(readFileSync(join(root, pinPath), "utf8")) as {
    package: string;
  };
  return pin.package;
}

function schemaOf(fixture: Fixture, object: ManagedObject): Schema | undefined {
  const [apiGroup = "", version = ""] = object.apiVersion.split("/");
  return fixture.definitions
    .find(
      (definition) =>
        definition.group === apiGroup && definition.kind === object.kind,
    )
    ?.versions.find((served) => served.name === version)?.openAPIV3Schema;
}

function problems(value: unknown, schema: Schema, path: string): string[] {
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    const allowed = schema.enum.map((item) => JSON.stringify(item)).join(", ");
    return [`${path} is ${JSON.stringify(value)}, not one of ${allowed}`];
  }
  if (Array.isArray(value)) {
    const items = schema.items;
    return items === undefined
      ? []
      : value.flatMap((item, index) =>
          problems(item, items, `${path}[${index}]`),
        );
  }
  if (
    typeof value !== "object" ||
    value === null ||
    schema["x-kubernetes-preserve-unknown-fields"] === true
  ) {
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => {
    const childPath = `${path}.${key}`;
    const property = schema.properties?.[key];
    if (property !== undefined) {
      return problems(child, property, childPath);
    }
    if (typeof schema.additionalProperties === "object") {
      return problems(child, schema.additionalProperties, childPath);
    }
    if (
      schema.properties === undefined ||
      schema.additionalProperties === true
    ) {
      return [];
    }
    return [`${childPath} is not a field of this kind. Remove it.`];
  });
}

function objectProblems(object: ManagedObject, fixture: Fixture): string[] {
  const name = `${object.kind} ${object.metadata.name}`;
  const schema = schemaOf(fixture, object);
  if (schema === undefined) {
    return [
      `${name} has no schema of ${object.apiVersion} in the fixture. Add the CRD of this kind from the pinned provider package to keycloak-provider-crds.jsonl.`,
    ];
  }
  return problems(object, schema, name);
}

function orphanProblems(object: ManagedObject): string[] {
  const policies = object.spec?.managementPolicies;
  if (JSON.stringify(policies) === JSON.stringify(orphanPolicies)) {
    return [];
  }
  return [
    `${object.kind} ${object.metadata.name}.spec.managementPolicies is ${JSON.stringify(policies)}, not ${JSON.stringify(orphanPolicies)}.`,
  ];
}

const keycloakGroup = /(^|\.)keycloak\.m\.crossplane\.io\//;

const isProviderObject = (object: ManagedObject): boolean =>
  keycloakGroup.test(object.apiVersion);

const isManaged = (object: ManagedObject): boolean =>
  isProviderObject(object) && object.kind !== "ClusterProviderConfig";

const client = { apiVersion: `${clientGroup}/v1alpha1`, kind: "Client" };

test("the fixture names the package that the environment pins, so a pin change without new schemas fails", async () => {
  assert.equal(
    (await loadFixture()).package,
    await pinnedPackage(),
    `${fixturePath} must name the package that ${pinPath} pins. Regenerate it: mise exec -- crane export <pinned package> - | tar -x -C <empty dir> package.yaml, then keep one JSON line per CRD of the chart's kinds, after a line with the package.`,
  );
});

test("each provider object of the render with every client on has no unknown field and no value outside an enum", async () => {
  const fixture = await loadFixture();
  const objects = (await renderEveryClient()).filter((object) =>
    isProviderObject(object),
  );
  assert.equal(
    objects.length,
    45,
    "the render holds 45 provider objects: 44 managed objects and the ClusterProviderConfig",
  );
  assert.deepEqual(
    objects.flatMap((object) => objectProblems(object, fixture)),
    [],
  );
});

test("the render with every client on holds each test client and its audience mapper, so the checks of this file cover them", async () => {
  const names = (await renderEveryClient())
    .filter(
      (object) =>
        object.kind === "Client" || object.kind === "AudienceProtocolMapper",
    )
    .map((object) => object.metadata.name);
  for (const name of testClientNames) {
    assert.ok(names.includes(name), `the render holds the Client ${name}`);
    assert.ok(
      names.includes(`${name}-audience`),
      `the render holds the AudienceProtocolMapper ${name}-audience`,
    );
  }
});

test("a spec field that the kind does not have fails and names the field", async () => {
  assert.deepEqual(
    objectProblems(
      {
        ...client,
        metadata: { name: "kore-cli" },
        spec: { deletionPolicy: "Orphan" },
      },
      await loadFixture(),
    ),
    [
      "Client kore-cli.spec.deletionPolicy is not a field of this kind. Remove it.",
    ],
  );
});

test("a value outside an enum fails and names the field and the allowed values", async () => {
  assert.deepEqual(
    objectProblems(
      {
        ...client,
        metadata: { name: "kore-cli" },
        spec: { managementPolicies: ["Observe", "Destroy"] },
      },
      await loadFixture(),
    ),
    [
      'Client kore-cli.spec.managementPolicies[1] is "Destroy", not one of "Observe", "Create", "Update", "Delete", "LateInitialize", "*"',
    ],
  );
});

test("each managed object keeps the orphan rule: its managementPolicies name no Delete and no *", async () => {
  const managed = (await renderEveryClient()).filter(isManaged);
  assert.deepEqual(managed.flatMap(orphanProblems), []);
});
