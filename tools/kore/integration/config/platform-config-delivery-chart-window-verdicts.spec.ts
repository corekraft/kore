import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { escapeRegExp, localPlatform } from "../local-platform-support.js";
import {
  failure,
  lock,
  namespaces,
} from "./platform-config-delivery-chart-support.js";
import {
  admitted,
  appProject,
} from "../platform-config-delivery-project-support.js";

const run = promisify(execFile);
const platform = await localPlatform();
const repoURL = "https://github.com/corekraft/kore.git";
const windowVerdicts = JSON.stringify({ environment: "local", repoURL });
const template = "templates/window-verdicts.yaml";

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

const withValue = (value: string) => ["--set-json", `windowVerdicts=${value}`];

test("with windowVerdicts absent the chart renders no window-verdicts Application, and renders byte-identical to the chart without its template (ADR 0226)", async () => {
  const chart = await chartPath();
  const without = await mkdtemp(join(tmpdir(), "kore-window-verdicts-"));
  try {
    await cp(chart, without, { recursive: true });
    await rm(join(without, template), { force: true });
    assert.equal(await renderChart(chart), await renderChart(without));
  } finally {
    await rm(without, { recursive: true, force: true });
  }
  const docs = documents(await renderChart(chart));
  assert.equal(named(docs, "Application", "window-verdicts").length, 0);
});

test("with windowVerdicts set, one Application syncs infra/window-verdicts/<environment> from the repository's main branch, without recursion, into observability, in the configuration project", async () => {
  const docs = documents(
    await renderChart(await chartPath(), ...withValue(windowVerdicts)),
  );
  const apps = named(docs, "Application", "window-verdicts");
  assert.equal(apps.length, 1);
  const [app] = apps;
  assert.match(app!, /^  namespace: argocd$/m);
  assert.match(app!, /^  project: "platform-configuration"$/m);
  assert.match(
    app!,
    new RegExp(`^    repoURL: "${escapeRegExp(repoURL)}"$`, "m"),
  );
  assert.match(app!, /^    path: "infra\/window-verdicts\/local"$/m);
  assert.match(app!, /^    targetRevision: "main"$/m);
  assert.match(app!, /^    directory:\n {6}recurse: false$/m);
  assert.match(
    app!,
    /^  destination:\n {4}server: https:\/\/kubernetes\.default\.svc\n {4}namespace: "observability"$/m,
  );
});

test("the window-verdicts Application syncs with prune off, self-heal on and server-side apply, and never replaces, forces or finalizes", async () => {
  const [app] = named(
    documents(
      await renderChart(await chartPath(), ...withValue(windowVerdicts)),
    ),
    "Application",
    "window-verdicts",
  );
  assert.match(app!, /^ {4}automated:\n {6}prune: false\n {6}selfHeal: true$/m);
  assert.match(app!, /^ {6}- ServerSideApply=true$/m);
  assert.match(app!, /^ {6}- ApplyOutOfSyncOnly=true$/m);
  assert.match(app!, /^ {6}- PruneLast=true$/m);
  assert.doesNotMatch(app!, /Replace=true|Force=true/);
  assert.doesNotMatch(app!, /prune: true/);
  assert.doesNotMatch(app!, /finalizers/);
});

test("the AppProject admits the repository as a source and observability as a destination, and the value changes nothing else", async () => {
  const chart = await chartPath();
  const off = appProject(documents(await renderChart(chart)));
  const on = appProject(
    documents(await renderChart(chart, ...withValue(windowVerdicts))),
  );
  const source = `    - "${repoURL}"\n`;
  const destination = `    - server: https://kubernetes.default.svc\n      namespace: "observability"\n`;
  assert.ok(on.includes(source), "the repository is a sourceRepo");
  assert.equal(admitted(off).destinations.includes("observability"), false);
  assert.ok(admitted(on).destinations.includes("observability"));
  assert.equal(on.replace(source, "").replace(destination, ""), off);
});

test("the window-verdicts Application admits no new cluster-scoped kind, since a ConfigMap is namespaced", async () => {
  const chart = await chartPath();
  const off = appProject(documents(await renderChart(chart)));
  const on = appProject(
    documents(await renderChart(chart, ...withValue(windowVerdicts))),
  );
  assert.deepEqual(admitted(on).clusterKinds, admitted(off).clusterKinds);
});

test("a windowVerdicts value without a repository URL is refused by the schema, so no Application is left without a source", async () => {
  const message = await failure(
    renderChart(
      await chartPath(),
      ...withValue(JSON.stringify({ environment: "local" })),
    ),
  );
  assert.match(message, /repoURL/);
});

test("a windowVerdicts repository URL that is not https is refused by the schema", async () => {
  const message = await failure(
    renderChart(
      await chartPath(),
      ...withValue(
        JSON.stringify({
          environment: "local",
          repoURL: "http://github.com/corekraft/kore.git",
        }),
      ),
    ),
  );
  assert.match(message, /repoURL/);
});

test("a windowVerdicts environment that is not a plain name is refused, so the synced path cannot leave infra/window-verdicts", async () => {
  const message = await failure(
    renderChart(
      await chartPath(),
      ...withValue(JSON.stringify({ environment: "../local", repoURL })),
    ),
  );
  assert.match(message, /environment/);
});

test("with windowVerdicts set the chart renders each handed-over release once, plus the AppProject and the one window-verdicts Application", async () => {
  const docs = documents(
    await renderChart(await chartPath(), ...withValue(windowVerdicts)),
  );
  assert.equal(named(docs, "Application", "kore-platform-config").length, 1);
  assert.equal(named(docs, "Application", "window-verdicts").length, 1);
  assert.equal(docs.length, Object.keys(lock()).length + 2);
});
