import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import {
  componentValues,
  flagEntry,
  loadRepository,
  notApplicableReason,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";
import {
  denyCoverageErrors,
  denyRuleCoverage,
  denyRules,
  type DenyRule,
} from "./application-admission-deny-support.js";
import { rejectionOf } from "./flag-manifest-support.js";

const run = promisify(execFile);
const flag = "application-admission-deny";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];
const denyValues =
  "infra/environments/common/values/gatekeeper-admission-deny.yaml";
const policiesFolder = "infra/policies";
const chartsFolder = "infra/charts";
const systemNamespaces = ["kube-node-lease", "kube-public", "kube-system"];
const insideWebhook: Record<string, string> = {
  grants: "an application runs there, so the namespace stays inside the webhook",
  "kore-signin-test":
    "a rule there refuses, so the namespace stays inside the webhook",
};

async function readDenyValues(root: string): Promise<{
  validatingWebhookFailurePolicy: string;
  validatingWebhookExemptNamespacesLabels: Record<string, string[]>;
}> {
  return JSON.parse(await readFile(join(root, denyValues), "utf8"));
}

async function exemptNamespaces(root: string): Promise<string[]> {
  const exempt = (await readDenyValues(root))
    .validatingWebhookExemptNamespacesLabels["kubernetes.io/metadata.name"];
  assert.ok(
    exempt,
    `${denyValues} names the exempt namespaces by kubernetes.io/metadata.name`,
  );
  return exempt;
}

async function plainConstraintFiles(root: string): Promise<string[]> {
  const entries = await readdir(join(root, policiesFolder), {
    recursive: true,
  });
  return entries
    .filter((entry) => /^[^/]+\/constraints\/[^/]+\.yaml$/.test(entry))
    .map((entry) => `${policiesFolder}/${entry}`)
    .sort();
}

async function constraintCharts(root: string): Promise<string[]> {
  const entries = await readdir(join(root, chartsFolder), { recursive: true });
  const charts = new Set<string>();
  for (const entry of entries) {
    const match = /^([^/]+)\/templates\/.+\.ya?ml$/.exec(entry);
    if (match === null) {
      continue;
    }
    const text = await readFile(join(root, chartsFolder, entry), "utf8");
    if (/^apiVersion: constraints\.gatekeeper\.sh\//m.test(text)) {
      charts.add(match[1]!);
    }
  }
  return [...charts].sort();
}

function componentForChart(repository: Repository, chart: string): Component {
  const path = `${chartsFolder}/${chart}`;
  const component = repository.catalog.components.find(
    (candidate) => candidate.chart === path,
  );
  assert.ok(
    component,
    `${path} declares a Gatekeeper constraint, but no component of infra/catalog/components.yaml renders it. Add the chart as a component, so the admission check sees its constraint.`,
  );
  return component;
}

function withComponentFlagOn(
  repository: Repository,
  component: Component,
): Repository {
  if (component.featureFlag === undefined) {
    return repository;
  }
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        [component.featureFlag]: true,
      },
    },
  };
}

async function renderChart(
  repository: Repository,
  chart: string,
  component: Component,
): Promise<string> {
  const { stdout } = await run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    { cwd: repository.root },
  );
  assert.match(
    stdout,
    /^apiVersion: constraints\.gatekeeper\.sh\//m,
    `${chartsFolder}/${chart} renders no Gatekeeper constraint with its flag ${component.featureFlag ?? "(none)"} on, so the admission check would see nothing. Check the values that turn the chart on.`,
  );
  return stdout;
}

test("application-admission-deny is a feature flag that applies to every overlay", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, flag);

  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, overlays);
});

test("every overlay sets application-admission-deny off, and each passes validation", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);

    assert.equal(repository.environment.features?.[flag], false, name);
    assert.equal(await rejectionOf(repository), "", name);
  }
});

test("Gatekeeper reads the deny values only while application-admission-deny is on", async () => {
  const repository = await loadRepository("nonprod");
  const gatekeeper = repository.catalog.components.find(
    ({ name }) => name === "gatekeeper",
  );
  assert.ok(gatekeeper, "the catalog names a gatekeeper component");
  const on = {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: true },
    },
  };

  assert.ok(!componentValues(repository, gatekeeper).includes(denyValues));
  assert.ok(componentValues(on, gatekeeper).includes(denyValues));
});

test("the deny values fail the webhook closed and exempt every platform namespace of the catalog and the system namespaces, except the one that stays inside the webhook, while database-backups is off", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(repository.environment.features?.["database-backups"], false);
  const values = await readDenyValues(repository.root);
  const platform = [
    ...new Set([
      ...systemNamespaces,
      ...repository.catalog.components.map(({ namespace }) => namespace),
    ]),
  ]
    .filter((namespace) => !Object.keys(insideWebhook).includes(namespace))
    .sort();

  assert.equal(values.validatingWebhookFailurePolicy, "Fail");
  assert.deepEqual(
    [
      ...new Set(
        values.validatingWebhookExemptNamespacesLabels[
          "kubernetes.io/metadata.name"
        ],
      ),
    ].sort(),
    platform,
  );
});

test("no Gatekeeper constraint, plain or rendered from its chart with the chart's flag on in every overlay that delivers it, denies in a namespace that the deny values exempt", async () => {
  const root = (await loadRepository("nonprod")).root;
  const exempt = await exemptNamespaces(root);
  const messages: string[] = [];
  const check = (file: string, text: string) =>
    messages.push(
      ...denyCoverageErrors(
        denyRuleCoverage(denyRules(file, text), exempt),
        denyValues,
      ),
    );
  for (const file of await plainConstraintFiles(root)) {
    check(file, await readFile(join(root, file), "utf8"));
  }
  const charts = await constraintCharts(root);
  assert.ok(
    charts.length > 0,
    `${chartsFolder} declares no chart with a constraint, so the scan found nothing to check`,
  );
  const rendered = new Set<string>();
  for (const name of overlays) {
    const base = await loadRepository(name);
    for (const chart of charts) {
      const component = componentForChart(base, chart);
      if (
        component.featureFlag !== undefined &&
        notApplicableReason(base.flags, component.featureFlag, name) !==
          undefined
      ) {
        continue;
      }
      const repository = withComponentFlagOn(base, component);
      check(
        `${chartsFolder}/${chart}/templates`,
        await renderChart(repository, chart, component),
      );
      rendered.add(chart);
    }
  }
  assert.deepEqual(
    charts.filter((chart) => !rendered.has(chart)),
    [],
    `each chart must render in at least one overlay that delivers it, so the check sees its constraint`,
  );

  assert.deepEqual(messages, []);
}, 600_000);

test("a deny constraint that a rendered chart declares is named by its rule and by each namespace it matches, once the webhook exempts that namespace", async () => {
  const repository = await loadRepository("nonprod");
  const root = repository.root;
  const denyNamespaced: DenyRule[] = [];
  for (const chart of await constraintCharts(root)) {
    const component = componentForChart(repository, chart);
    const rendered = await renderChart(
      withComponentFlagOn(repository, component),
      chart,
      component,
    );
    const file = `${chartsFolder}/${chart}/templates`;
    denyNamespaced.push(
      ...denyRules(file, rendered).filter(
        (rule) => rule.namespaces !== undefined && rule.namespaces.length > 0,
      ),
    );
  }
  assert.ok(
    denyNamespaced.length > 0,
    "the rendered charts declare no deny constraint with a namespace match, so this test would prove nothing",
  );
  for (const rule of denyNamespaced) {
    for (const namespace of rule.namespaces ?? []) {
      const message = denyCoverageErrors(
        denyRuleCoverage([rule], [namespace]),
        denyValues,
      ).join("\n");
      assert.ok(message.includes(rule.rule), message);
      assert.ok(message.includes(namespace), message);
    }
  }
}, 600_000);
