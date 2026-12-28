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

const enabled = ["--set", "keycloakClients.enabled=true"];

const documentsOf = (rendered: string, kind: string): string[] =>
  rendered
    .split(/^---$/m)
    .filter((part) => new RegExp(`^kind: ${kind}$`, "m").test(part));

test("the default render of the flag service resources chart is empty", async () => {
  const rendered = await render();
  assert.equal(documentsOf(rendered, "ExternalSecret").length, 0);
  assert.equal(rendered.replace(/^#.*$/gm, "").trim(), "");
});

test("with keycloakClients disabled the render holds no external secret", async () => {
  const rendered = await render(["--set", "keycloakClients.enabled=false"]);
  assert.equal(documentsOf(rendered, "ExternalSecret").length, 0);
});

test("with keycloakClients enabled the render holds no Keycloak client, because the platform chart owns them", async () => {
  const rendered = await render(enabled);
  assert.equal(documentsOf(rendered, "Client").length, 0);
  assert.equal(/keycloak\.m\.crossplane\.io/.test(rendered), false);
  assert.equal(/clientId:/.test(rendered), false);
});

test("the chart files hold no Keycloak, Crossplane or Client object", async () => {
  const root = await findRoot();
  const files = await filesUnder(join(root, chartPath));
  assert.ok(files.length > 0);
  for (const file of files) {
    const text = await readFile(file, "utf8");
    assert.equal(
      /keycloak\.|crossplane|^kind: Client$/im.test(text),
      false,
      `${relative(root, file)} names a Keycloak, Crossplane or Client object`,
    );
  }
});

test("with keycloakClients enabled the external secret names the API key secret and holds no value, with the secret store from the default value", async () => {
  const rendered = await render(enabled);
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
  assert.equal(/^kind: Secret$/m.test(rendered), false);
  assert.equal(
    /^[ \t]*(stringData|value):[ \t]*\S/m.test(document ?? ""),
    false,
  );
});

test("a value for platform.secretStore changes the secret store of the external secret", async () => {
  const rendered = await render([
    ...enabled,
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
      (isServiceRecord &&
        path !== "infra/services/flag-service.yaml" &&
        serviceNamedFlagger.test(text))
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

test("no environment overlay sets keycloakClients, so the chart stays off in every environment", async () => {
  const root = await findRoot();
  const overlays = join(root, "infra/environments");
  const namers: string[] = [];
  for (const file of await filesUnder(overlays)) {
    if ((await readFile(file, "utf8")).includes("keycloakClients")) {
      namers.push(relative(root, file));
    }
  }
  assert.deepEqual(namers, []);
});
