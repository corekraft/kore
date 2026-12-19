import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";
import { validatePortability } from "../../src/diagnostics/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const run = promisify(execFile);

const chartPath = "apps/flagger/charts/resources";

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
  const { stdout } = await run("helm", [
    "template",
    "flag-service-resources",
    join(root, chartPath),
    "--namespace",
    "flag-service",
    ...set,
  ]);
  return stdout;
}

const onEnvironment = (environment: string): string[] => [
  "--set",
  `environment=${environment}`,
];

const documentsOf = (rendered: string, kind: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));

const fieldOf = (document: string, field: string): string | undefined =>
  new RegExp(`^[ \\t]+${field}: (.+)$`, "m").exec(document)?.[1]?.trim();

const clientIdOf = (document: string): string | undefined =>
  fieldOf(document, "clientId");

const grantOf = (document: string): Record<string, string | undefined> => ({
  accessType: fieldOf(document, "accessType"),
  serviceAccountsEnabled: fieldOf(document, "serviceAccountsEnabled"),
  standardFlowEnabled: fieldOf(document, "standardFlowEnabled"),
  directAccessGrantsEnabled: fieldOf(document, "directAccessGrantsEnabled"),
  oauth2DeviceAuthorizationGrantEnabled: fieldOf(
    document,
    "oauth2DeviceAuthorizationGrantEnabled",
  ),
});

test("the default render of the flag service resources chart is empty", async () => {
  const rendered = await render();
  assert.equal(documentsOf(rendered, "Client").length, 0);
  assert.equal(documentsOf(rendered, "ExternalSecret").length, 0);
  assert.equal(rendered.replace(/^#.*$/gm, "").trim(), "");
});

test("on kore-nonprod the render holds the four clients by clientId, each on its own grant", async () => {
  const documents = documentsOf(
    await render(onEnvironment("kore-nonprod")),
    "Client",
  );
  const byId = new Map(
    documents.map((document) => [clientIdOf(document), document]),
  );
  assert.deepEqual(
    [...byId.keys()].sort((a, b) => String(a).localeCompare(String(b))),
    [...confidentialClients, publicClient].sort((a, b) => a.localeCompare(b)),
  );
  for (const clientId of confidentialClients) {
    assert.deepEqual(
      grantOf(byId.get(clientId) ?? ""),
      clientOnClientCredentials,
      `${clientId} takes the client credentials grant`,
    );
  }
  assert.deepEqual(
    grantOf(byId.get(publicClient) ?? ""),
    clientOnDeviceGrant,
    `${publicClient} takes the device authorization grant`,
  );
});

test("on kore-nonprod each client sits in the platform realm under the keycloak provider config", async () => {
  const documents = documentsOf(
    await render(onEnvironment("kore-nonprod")),
    "Client",
  );
  assert.equal(documents.length, 4);
  for (const document of documents) {
    assert.match(
      document,
      /^apiVersion: openidclient\.keycloak\.m\.crossplane\.io\/v1alpha1$/m,
    );
    assert.match(document, /^ {2}namespace: flag-service$/m);
    assert.match(
      document,
      /providerConfigRef:\n\s+kind: ClusterProviderConfig\n\s+name: keycloak\n/,
    );
    assert.equal(fieldOf(document, "realmId"), "platform");
  }
});

test("on kore-prod the render holds no client and no external secret", async () => {
  const rendered = await render(onEnvironment("kore-prod"));
  assert.equal(documentsOf(rendered, "Client").length, 0);
  assert.equal(documentsOf(rendered, "ExternalSecret").length, 0);
});

test("on an environment that is empty the render holds no client", async () => {
  const rendered = await render(onEnvironment(""));
  assert.equal(documentsOf(rendered, "Client").length, 0);
});

test("on kore-nonprod each confidential client names its secret by clientSecretSecretRef, and the render holds no secret value", async () => {
  const rendered = await render(onEnvironment("kore-nonprod"));
  const clients = documentsOf(rendered, "Client");
  for (const clientId of confidentialClients) {
    const document = clients.find((d) => clientIdOf(d) === clientId) ?? "";
    assert.match(
      document,
      new RegExp(
        `clientSecretSecretRef:\\n\\s+name: ${clientId}-oidc\\n\\s+key: client-secret`,
      ),
    );
  }
  const cli = clients.find((d) => clientIdOf(d) === publicClient) ?? "";
  assert.equal(/clientSecretSecretRef/.test(cli), false);
  assert.equal(/^\s*clientSecret:/m.test(rendered), false);
  assert.equal(/^kind: Secret$/m.test(rendered), false);
});

test("on kore-nonprod the external secret names the API key secret and holds no value, with the secret store from the default value", async () => {
  const rendered = await render(onEnvironment("kore-nonprod"));
  const [document, ...others] = documentsOf(rendered, "ExternalSecret");
  assert.equal(others.length, 0);
  assert.match(document ?? "", /^apiVersion: external-secrets\.io\/v1$/m);
  assert.match(document ?? "", /^ {2}name: flag-service-api-key$/m);
  assert.match(document ?? "", /^ {4}name: flag-service-api-key$/m);
  assert.match(
    document ?? "",
    /secretStoreRef:\n\s+kind: ClusterSecretStore\n\s+name: "platform-secrets"/,
  );
  assert.match(
    document ?? "",
    /remoteRef: \{ key: flag-service-api-key, property: FLAG_SERVICE_API_KEY \}/,
  );
  assert.equal(
    /^[ \t]*(stringData|value):[ \t]*\S/m.test(document ?? ""),
    false,
  );
});

test("a value for platform.secretStore changes the secret store of the external secret", async () => {
  const rendered = await render([
    ...onEnvironment("kore-nonprod"),
    "--set",
    "platform.secretStore=another-store",
  ]);
  assert.match(
    rendered,
    /secretStoreRef:\n\s+kind: ClusterSecretStore\n\s+name: "another-store"/,
  );
});

test("the flag service resources chart passes the portability check with real helm", async () => {
  const repository = await loadRepository("local");
  const report = await validatePortability(repository, new ProcessRunner());
  assert.ok(report.applications.includes("flagger"));
});

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await filesUnder(path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

test("nothing in infra names the flag service resources chart, so nothing wires it", async () => {
  const root = await findRoot();
  const infra = join(root, "infra");
  const skipped = [join(infra, "catalog"), join(infra, "plans")];
  const files = (await filesUnder(infra)).filter(
    (file) => !skipped.some((directory) => file.startsWith(`${directory}/`)),
  );
  const serviceRecord = /(^|\/)(services\/[^/]+)$/;
  const serviceNamedFlagger =
    /["']?name["']?\s*:\s*["']?(flagger|flag-service)["']?\s*[,}\n]/;
  const namers: string[] = [];
  for (const file of files) {
    const path = relative(root, file);
    const text = await readFile(file, "utf8");
    const isServiceRecord =
      serviceRecord.test(path) &&
      /["']?kind["']?\s*:\s*["']?Service["']?/.test(text);
    const isApplication =
      /kind: Application(Set)?\b|"kind": "Application(Set)?"/.test(text);
    if (!isServiceRecord && !isApplication) {
      continue;
    }
    if (
      text.includes(chartPath) ||
      (isServiceRecord && serviceNamedFlagger.test(text))
    ) {
      namers.push(path);
    }
  }
  assert.deepEqual(
    namers,
    [],
    `these files wire the flag service resources chart; a later ticket wires it: ${namers.join(", ")}`,
  );
});
