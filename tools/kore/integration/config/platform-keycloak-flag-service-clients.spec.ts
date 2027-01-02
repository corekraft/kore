import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  namedClients,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

interface ChartClient {
  name: string;
  credential: string;
  roles: string[];
  displayName: string;
}

async function chartClients(): Promise<ChartClient[]> {
  const root = await findRoot();
  const { stdout } = await run("yq", [
    "--output-format=json",
    ".flagServiceClients.clients",
    join(root, "infra/charts/platform-keycloak/values.yaml"),
  ]);
  return JSON.parse(stdout) as ChartClient[];
}

const confidentialClients = [
  "flags-platform-agent",
  "flags-lane-agent",
  "flags-hold-mirror",
];
const publicClient = "flags-cli";

const clientOnDeviceGrant = {
  accessType: "PUBLIC",
  serviceAccountsEnabled: "false",
  standardFlowEnabled: "false",
  directAccessGrantsEnabled: "false",
  oauth2DeviceAuthorizationGrantEnabled: "true",
};

const clientOnClientCredentials = {
  accessType: "CONFIDENTIAL",
  serviceAccountsEnabled: "true",
  standardFlowEnabled: "false",
  directAccessGrantsEnabled: "false",
  oauth2DeviceAuthorizationGrantEnabled: "false",
};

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

const enabled = ["--set", "flagServiceClients.enabled=true"];

const personClient = /^  name: kore-lanes-person$/m;

const clientDocuments = (rendered: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => /^kind: Client$/m.test(part) && !personClient.test(part));

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

const clientIdOf = (document: string): string | undefined =>
  fieldOf(document, "clientId");

test("the default render holds none of the four flag service clients, so with the flag off nothing reaches a cluster", async () => {
  const clients = clientDocuments(await render()).map(clientIdOf);
  assert.deepEqual(clients, []);
});

test("with flagServiceClients enabled the render holds the four clients by clientId, each on its own grant", async () => {
  const documents = clientDocuments(await render(enabled));
  const byId = new Map(
    documents.map((document) => [clientIdOf(document), document]),
  );
  assert.deepEqual(
    [...byId.keys()].sort((a, b) => String(a).localeCompare(String(b))),
    [...confidentialClients, publicClient].sort((a, b) => a.localeCompare(b)),
  );
  for (const clientId of confidentialClients) {
    const document = byId.get(clientId) ?? "";
    assert.deepEqual(
      {
        accessType: fieldOf(document, "accessType"),
        serviceAccountsEnabled: fieldOf(document, "serviceAccountsEnabled"),
        standardFlowEnabled: fieldOf(document, "standardFlowEnabled"),
        directAccessGrantsEnabled: fieldOf(
          document,
          "directAccessGrantsEnabled",
        ),
        oauth2DeviceAuthorizationGrantEnabled: fieldOf(
          document,
          "oauth2DeviceAuthorizationGrantEnabled",
        ),
      },
      clientOnClientCredentials,
      `${clientId} takes the client credentials grant`,
    );
  }
  const cli = byId.get(publicClient) ?? "";
  assert.deepEqual(
    {
      accessType: fieldOf(cli, "accessType"),
      serviceAccountsEnabled: fieldOf(cli, "serviceAccountsEnabled"),
      standardFlowEnabled: fieldOf(cli, "standardFlowEnabled"),
      directAccessGrantsEnabled: fieldOf(cli, "directAccessGrantsEnabled"),
      oauth2DeviceAuthorizationGrantEnabled: fieldOf(
        cli,
        "oauth2DeviceAuthorizationGrantEnabled",
      ),
    },
    clientOnDeviceGrant,
    `${publicClient} takes the device authorization grant`,
  );
});

test("each confidential client names its secret by clientSecretSecretRef, and the render holds no secret value", async () => {
  const rendered = await render(enabled);
  for (const clientId of confidentialClients) {
    const document =
      clientDocuments(rendered).find((d) => clientIdOf(d) === clientId) ?? "";
    assert.match(
      document,
      new RegExp(
        `clientSecretSecretRef:\\n\\s+name: ${clientId}-oidc\\n\\s+key: client-secret`,
      ),
    );
  }
  assert.equal(/^\s*clientSecret:/m.test(rendered), false);
  assert.equal(/^kind: Secret$/m.test(rendered), false);
});

test("each flag service client keeps the orphan rule of its Keycloak client and is never pruned by Argo, so a revert re-adopts it", async () => {
  const documents = clientDocuments(await render(enabled));
  assert.equal(documents.length, 4);
  for (const document of documents) {
    const clientId = clientIdOf(document);
    assert.match(
      document,
      /^  managementPolicies: \["Observe", "Create", "Update", "LateInitialize"\]$/m,
      `${clientId} keeps the orphan rule`,
    );
    assert.match(
      document,
      /^    argocd\.argoproj\.io\/sync-options: Prune=false$/m,
      `${clientId} is never pruned by Argo`,
    );
  }
});

test("the chart values list the four flag service clients as namedClients returns them, each with its credential mode", async () => {
  const listed = await chartClients();
  const requests = listed.map(({ name, credential, roles }) => ({
    name,
    credential,
    roles,
  }));
  const result = namedClients({ requests, allowedRoles: [] });
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.clients,
    [...requests].sort((a, b) => (a.name < b.name ? -1 : 1)),
  );
  assert.deepEqual(
    Object.fromEntries(
      listed.map(({ name, credential }) => [name, credential]),
    ),
    {
      "flags-cli": "device-code",
      "flags-hold-mirror": "client-secret",
      "flags-lane-agent": "client-secret",
      "flags-platform-agent": "client-secret",
    },
  );
});

const onlyClient = (client: Partial<ChartClient>): string[] => [
  ...enabled,
  "--set-json",
  `flagServiceClients.clients=${JSON.stringify([
    {
      name: "flags-cli",
      credential: "device-code",
      roles: [],
      displayName: "Flags CLI",
      ...client,
    },
  ])}`,
];

test("a client whose credential mode the chart does not map fails the render, and the error names that mode", async () => {
  await assert.rejects(
    render(onlyClient({ credential: "federated-jwt" })),
    /"federated-jwt", which the chart does not map/,
  );
});

test("a client that asks for a role fails the render, because the chart maps no roles yet", async () => {
  await assert.rejects(
    render(onlyClient({ roles: ["admin"] })),
    /"flags-cli" takes roles, which the chart does not map yet/,
  );
});
