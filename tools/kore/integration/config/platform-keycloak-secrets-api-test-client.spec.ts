import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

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

const storeName = "test-clients-store";
const enabled = [
  "--set",
  "secretsApiTestClient.enabled=true",
  "--set-string",
  `secretsApiTestClient.secretStore=${storeName}`,
];
const enabledWithoutStore = ["--set", "secretsApiTestClient.enabled=true"];

const testClientNames = [
  "made-up-secrets-api-client",
  "made-up-secrets-api-client-2",
];

const testClientObjects = (rendered: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => /^  name: made-up-secrets-api-client/m.test(part));

const kindOf = (document: string): string | undefined =>
  /^kind: (.+)$/m.exec(document)?.[1]?.trim();

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

const clientOf = (objects: string[], clientId: string): string | undefined =>
  objects.find(
    (document) =>
      kindOf(document) === "Client" && fieldOf(document, "clientId") === clientId,
  );

const mapperOf = (objects: string[], clientId: string): string | undefined =>
  objects.find(
    (document) =>
      kindOf(document) === "AudienceProtocolMapper" &&
      new RegExp(`clientIdRef:\\n\\s+name: ${clientId}\\n`).test(document),
  );

test("the default render holds no secrets API test client, so with the flag off nothing reaches a cluster", async () => {
  assert.deepEqual(testClientObjects(await render()), []);
});

test("with the test clients on and no secretStore, the render refuses, naming the value, the environment values file, the keycloak namespace, the client paths and the ticket", async () => {
  await assert.rejects(render(enabledWithoutStore), (error: Error) => {
    assert.match(error.message, /secretsApiTestClient\.secretStore is empty/);
    assert.match(
      error.message,
      /infra\/environments\/local\/values\/platform-keycloak\.yaml/,
    );
    assert.match(error.message, /a SecretStore of the namespace keycloak/);
    assert.match(
      error.message,
      /keycloak\/agent-clients\/<client>, property value/,
    );
    assert.match(
      error.message,
      /https:\/\/github\.com\/corekraft\/kore\/issues\/8512/,
    );
    return true;
  });
});

test("with the test clients on and an environment values file that names the store, the render succeeds and each ExternalSecret reads from that store", async () => {
  const valuesFile = join(
    await findRoot(),
    "tools/kore/integration/config/fixtures/platform-keycloak-test-clients-store.yaml",
  );
  const externalSecrets = documentsOf(
    await render([...enabledWithoutStore, "--values", valuesFile]),
    "ExternalSecret",
  );
  assert.equal(externalSecrets.length, testClientNames.length);
  for (const document of externalSecrets) {
    assert.match(
      document,
      new RegExp(
        `secretStoreRef:\\n\\s+kind: SecretStore\\n\\s+name: ${storeName}\\n`,
      ),
    );
  }
});

test("each test ExternalSecret reads its client secret from the secretStore that the value names", async () => {
  const objects = testClientObjects(await render(enabled));
  const externalSecrets = objects.filter(
    (document) => kindOf(document) === "ExternalSecret",
  );
  assert.equal(externalSecrets.length, testClientNames.length);
  for (const document of externalSecrets) {
    assert.match(
      document,
      new RegExp(
        `secretStoreRef:\\n\\s+kind: SecretStore\\n\\s+name: ${storeName}\\n`,
      ),
    );
  }
});

test("with the flag on the render holds one Client, one ExternalSecret and one AudienceProtocolMapper for each test client, and nothing else of their names, so no groups mapper is rendered", async () => {
  const objects = testClientObjects(await render(enabled));
  assert.deepEqual(
    objects
      .map(kindOf)
      .sort((a, b) => String(a).localeCompare(String(b))),
  [
    "AudienceProtocolMapper",
    "AudienceProtocolMapper",
    "Client",
    "Client",
    "ExternalSecret",
    "ExternalSecret",
  ]);
});

test("each test Client takes the service account grant with a five-minute token and no standard token exchange, and is named by its own clientId", async () => {
  const objects = testClientObjects(await render(enabled));
  for (const clientId of testClientNames) {
    const client = clientOf(objects, clientId);
    assert.ok(client, `the render holds the Client ${clientId}`);
    assert.deepEqual(
      {
        clientId: fieldOf(client, "clientId"),
        enabled: fieldOf(client, "enabled"),
        accessType: fieldOf(client, "accessType"),
        serviceAccountsEnabled: fieldOf(client, "serviceAccountsEnabled"),
        standardFlowEnabled: fieldOf(client, "standardFlowEnabled"),
        directAccessGrantsEnabled: fieldOf(client, "directAccessGrantsEnabled"),
        standardTokenExchangeEnabled: fieldOf(
          client,
          "standardTokenExchangeEnabled",
        ),
        fullScopeAllowed: fieldOf(client, "fullScopeAllowed"),
        accessTokenLifespan: fieldOf(client, "accessTokenLifespan"),
      },
      {
        clientId,
        enabled: "true",
        accessType: "CONFIDENTIAL",
        serviceAccountsEnabled: "true",
        standardFlowEnabled: "false",
        directAccessGrantsEnabled: "false",
        standardTokenExchangeEnabled: "false",
        fullScopeAllowed: "false",
        accessTokenLifespan: '"300"',
      },
    );
    assert.match(
      client,
      new RegExp(
        `clientSecretSecretRef:\\n\\s+name: ${clientId}-oidc\\n\\s+key: client-secret`,
      ),
    );
    assert.doesNotMatch(client, /writeConnectionSecretToRef/);
  }
});

test("each test AudienceProtocolMapper adds only the custom audience secrets-api to the access token of its own test Client", async () => {
  const objects = testClientObjects(await render(enabled));
  for (const clientId of testClientNames) {
    const mapper = mapperOf(objects, clientId);
    assert.ok(mapper, `the render holds the AudienceProtocolMapper of ${clientId}`);
    assert.deepEqual(
      {
        includedCustomAudience: fieldOf(mapper, "includedCustomAudience"),
        addToAccessToken: fieldOf(mapper, "addToAccessToken"),
        addToIdToken: fieldOf(mapper, "addToIdToken"),
      },
      {
        includedCustomAudience: '"secrets-api"',
        addToAccessToken: "true",
        addToIdToken: "false",
      },
    );
  }
});

const disabled = [
  "--set",
  "secretsApiTestClient.disabled=true",
  "--set-string",
  `secretsApiTestClient.secretStore=${storeName}`,
];

test("with disabled on the render holds both test Clients with enabled false, their ExternalSecrets and mappers, and the Prune=false annotation", async () => {
  const objects = testClientObjects(await render(disabled));
  assert.deepEqual(
    objects
      .map(kindOf)
      .sort((a, b) => String(a).localeCompare(String(b))),
    [
      "AudienceProtocolMapper",
      "AudienceProtocolMapper",
      "Client",
      "Client",
      "ExternalSecret",
      "ExternalSecret",
    ],
  );
  for (const clientId of testClientNames) {
    const client = clientOf(objects, clientId) ?? "";
    assert.equal(fieldOf(client, "enabled"), "false");
    assert.match(client, /argocd\.argoproj\.io\/sync-options: Prune=false/);
  }
});

test("with disabled on and the flag on the test Clients stay rendered with enabled false", async () => {
  const objects = testClientObjects(
    await render([...enabled, ...disabled]),
  );
  for (const clientId of testClientNames) {
    assert.equal(fieldOf(clientOf(objects, clientId) ?? "", "enabled"), "false");
  }
});

const documentsOf = (rendered: string, kind: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));

const nameOf = (document: string): string | undefined =>
  /^  name: (.+)$/m.exec(document)?.[1]?.trim();

test("with the flag off the render holds no ExternalSecret, so nothing reads a store path", async () => {
  assert.deepEqual(documentsOf(await render(), "ExternalSecret"), []);
});

test("with the flag on the render holds one ExternalSecret for each test client, which writes its secret from the store that the value names at the path of its own client", async () => {
  const externalSecrets = documentsOf(await render(enabled), "ExternalSecret");
  assert.deepEqual(
    externalSecrets.map(nameOf).sort((a, b) => String(a).localeCompare(String(b))),
    [
      "made-up-secrets-api-client-2-oidc",
      "made-up-secrets-api-client-oidc",
    ],
  );
  for (const clientId of testClientNames) {
    const secret = externalSecrets.find(
      (document) => nameOf(document) === `${clientId}-oidc`,
    );
    assert.ok(secret, `the render holds the ExternalSecret of ${clientId}`);
    assert.match(secret, /apiVersion: external-secrets\.io\/v1\n/);
    assert.match(
      secret,
      new RegExp(`kind: SecretStore\\n\\s+name: ${storeName}\\n`),
    );
    assert.match(secret, new RegExp(`target:\\n\\s+name: ${clientId}-oidc\\n`));
    assert.match(secret, /creationPolicy: Owner/);
    assert.match(secret, /deletionPolicy: Delete/);
    assert.match(secret, /refreshInterval: 1m/);
    assert.match(secret, /secretKey: client-secret/);
    assert.match(
      secret,
      new RegExp(
        `key: "keycloak/agent-clients/${clientId}"\\n\\s+property: value`,
      ),
    );
  }
  assert.doesNotMatch(await render(enabled), /^\s+client-secret: /m);
});
