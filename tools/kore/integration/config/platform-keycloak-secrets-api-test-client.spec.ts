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

const enabled = ["--set", "secretsApiTestClient.enabled=true"];

const testClientNames = ["secrets-api-test-client", "secrets-api-test-client-2"];

const testClientObjects = (rendered: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => /^  name: secrets-api-test-client/m.test(part));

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

test("with the flag on the render holds one Client and one AudienceProtocolMapper for each test client, and nothing else of their names, so no groups mapper is rendered", async () => {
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
