import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { localPlatform } from "../local-platform-support.js";
import {
  failure,
  lock,
  namespaces,
} from "./platform-config-delivery-chart-support.js";

const run = promisify(execFile);
const platform = await localPlatform();
const repoURL = "https://github.com/corekraft/kore.git";
const sealedSecretDelivery = JSON.stringify({
  environment: "nonprod",
  repoURL,
});
const sealedSecretNamespaces = JSON.stringify(["cert-manager", "kore-backup"]);
const template = "templates/sealed-secrets.yaml";

const chartPath = async () =>
  join(await findRoot(), "infra/charts/platform-config-delivery");

async function renderChart(chart: string, ...set: string[]): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "platform-config-delivery",
    chart,
    "--set-json",
    `charts=${JSON.stringify(lock())}`,
    "--set-json",
    `namespaces=${JSON.stringify(await namespaces())}`,
    "--set-string",
    "gatewayClassName=agentgateway",
    "--set-string",
    `platformDomain=${platform.domain}`,
    "--set-string",
    `platformHostname=*.platform.${platform.domain}`,
    ...set,
  ]);
  return stdout;
}

const documents = (stdout: string): string[] =>
  stdout.split("\n---\n").filter((doc) => /^kind:/m.test(doc));

const named = (docs: string[], kind: string, name: string): string[] =>
  docs.filter(
    (doc) =>
      new RegExp(`^kind: ${kind}$`, "m").test(doc) &&
      new RegExp(`^  name: ${name}$`, "m").test(doc),
  );

const withDelivery = () => [
  "--set-json",
  `sealedSecretDelivery=${sealedSecretDelivery}`,
  "--set-json",
  `sealedSecretNamespaces=${sealedSecretNamespaces}`,
];

test("with sealedSecretDelivery absent the chart renders byte-identical to the chart without its template, and no sealed-secret-files Application", async () => {
  const chart = await chartPath();
  const without = await mkdtemp(join(tmpdir(), "kore-sealed-secrets-"));
  try {
    await cp(chart, without, { recursive: true });
    await rm(join(without, template), { force: true });
    assert.equal(await renderChart(chart), await renderChart(without));
  } finally {
    await rm(without, { recursive: true, force: true });
  }
  const docs = documents(await renderChart(chart));
  assert.equal(named(docs, "Application", "sealed-secret-files").length, 0);
});

test("with sealedSecretDelivery set, one Application syncs infra/environments/<environment>/sealed from the repository's main branch, without recursion, in the configuration project", async () => {
  const docs = documents(
    await renderChart(await chartPath(), ...withDelivery()),
  );
  const apps = named(docs, "Application", "sealed-secret-files");
  assert.equal(apps.length, 1);
  const [app] = apps;
  assert.match(app!, /^  namespace: argocd$/m);
  assert.match(app!, /^  project: "platform-configuration"$/m);
  assert.match(
    app!,
    new RegExp(`^    repoURL: "${repoURL.replaceAll(".", "\\.")}"$`, "m"),
  );
  assert.match(app!, /^    path: "infra\/environments\/nonprod\/sealed"$/m);
  assert.match(app!, /^    targetRevision: "main"$/m);
  assert.match(app!, /^    directory:\n {6}recurse: false$/m);
  assert.match(
    app!,
    /^  destination:\n {4}server: https:\/\/kubernetes\.default\.svc\n {4}namespace: "cert-manager"$/m,
  );
});

test("the sealed-secret-files Application syncs with prune off, self-heal on and server-side apply, so removing a file from git never deletes a secret", async () => {
  const [app] = named(
    documents(await renderChart(await chartPath(), ...withDelivery())),
    "Application",
    "sealed-secret-files",
  );
  assert.match(app!, /^ {4}automated:\n {6}prune: false\n {6}selfHeal: true$/m);
  assert.match(app!, /^ {6}- ServerSideApply=true$/m);
  assert.match(app!, /^ {6}- PruneLast=true$/m);
  assert.doesNotMatch(app!, /prune: true/);
  assert.doesNotMatch(app!, /Replace=true|Force=true/);
  assert.doesNotMatch(app!, /finalizers/);
});

test("a sealedSecretNamespaces entry that is not a namespace name is refused by the schema, and a wildcard is refused too", async () => {
  for (const entry of ["*", "Cert_Manager", "../kore-backup"]) {
    const message = await failure(
      renderChart(
        await chartPath(),
        "--set-json",
        `sealedSecretDelivery=${sealedSecretDelivery}`,
        "--set-json",
        `sealedSecretNamespaces=${JSON.stringify([entry])}`,
      ),
    );
    assert.match(
      message,
      /at '\/sealedSecretNamespaces\/0': '.*' does not match pattern/,
      entry,
    );
  }
});

test("with sealedSecretDelivery set the chart renders each handed-over release once, plus the AppProject and the one sealed-secret-files Application", async () => {
  const docs = documents(
    await renderChart(await chartPath(), ...withDelivery()),
  );
  assert.equal(named(docs, "Application", "kore-platform-config").length, 1);
  assert.equal(named(docs, "Application", "sealed-secret-files").length, 1);
  assert.equal(docs.length, Object.keys(lock()).length + 2);
});
