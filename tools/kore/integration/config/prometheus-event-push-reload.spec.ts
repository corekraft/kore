import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { componentValues, loadRepository } from "../../src/config/index.js";

const pushFlag = "event-push-target";
const collectorFlag = "collector-health-alerts";
const podRulesFlag = "agentgateway-pod-scrape-rules";
const reloadLayer =
  "infra/environments/common/values/prometheus-event-push-reload.yaml";
const mainPrometheusValues = "infra/environments/common/values/prometheus.yaml";
const ruleDir = "/etc/kore/rules";
const scrapeFile = `${ruleDir}/event-push-target-scrape.yaml`;
const ruleMountEntry = {
  name: "kore-prometheus-rules",
  mountPath: ruleDir,
  configMap: "kore-prometheus-rules",
  readOnly: true,
};
const environments = ["local", "vps"] as const;

type Json = Record<string, unknown>;

const isMap = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function merge(base: Json, layer: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(layer)) {
    const prior = out[key];
    out[key] = isMap(prior) && isMap(value) ? merge(prior, value) : value;
  }
  return out;
}

async function renderedPrometheus(
  environment: string,
  features: Record<string, boolean>,
): Promise<Json> {
  const base = await loadRepository(environment);
  const repository = {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...features },
    },
  };
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "prometheus",
  );
  assert.ok(component, "prometheus is a catalog component");
  let rendered: Json = {};
  for (const path of componentValues(repository, component)) {
    const layer = JSON.parse(
      await readFile(join(repository.root, path), "utf8"),
    );
    rendered = merge(rendered, layer);
  }
  return rendered;
}

const serverConfigOf = (rendered: Json): Json =>
  ((rendered.serverFiles as Json | undefined)?.["prometheus.yml"] as
    Json | undefined) ?? {};

const reloaderOf = (rendered: Json): Json =>
  ((rendered.configmapReload as Json | undefined)?.prometheus as
    Json | undefined) ?? {};

const pushOnly = {
  [pushFlag]: true,
  [collectorFlag]: false,
  [podRulesFlag]: false,
};
const pushOff = {
  [pushFlag]: false,
  [collectorFlag]: false,
  [podRulesFlag]: false,
};

test.each(environments)(
  "with event-push-target on, the %s prometheus release loads the push target scrape file through scrape_config_files",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, pushOnly);
    assert.deepEqual(serverConfigOf(rendered).scrape_config_files, [
      scrapeFile,
    ]);
  },
);

test.each(environments)(
  "with event-push-target on, the %s config reloader mounts kore-prometheus-rules and watches /etc/kore/rules, so a flag flip reloads Prometheus",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, pushOnly);
    assert.deepEqual(reloaderOf(rendered).extraConfigmapMounts, [
      ruleMountEntry,
    ]);
    assert.deepEqual(reloaderOf(rendered).extraVolumeDirs, [ruleDir]);
  },
);

test.each(environments)(
  "with event-push-target off, the %s prometheus release loads no scrape file and mounts no reloader rules, as on main",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, pushOff);
    assert.equal(serverConfigOf(rendered).scrape_config_files, undefined);
    assert.equal(reloaderOf(rendered).extraConfigmapMounts, undefined);
    assert.equal(reloaderOf(rendered).extraVolumeDirs, undefined);
  },
);

test.each(environments)(
  "with event-push-target off, the %s prometheus component takes the same values as without the reload layer",
  async (environment) => {
    const repository = await loadRepository(environment);
    const prometheus = repository.catalog.components.find(
      ({ name }) => name === "prometheus",
    );
    assert.ok(prometheus, "prometheus is a catalog component");
    const off = {
      ...repository,
      environment: {
        ...repository.environment,
        features: { ...repository.environment.features, ...pushOff },
      },
    };
    const withoutLayer = {
      ...prometheus,
      values: (prometheus.values ?? []).filter((path) => path !== reloadLayer),
    };
    assert.deepEqual(
      componentValues(off, prometheus),
      componentValues(off, withoutLayer),
    );
    assert.equal(prometheus.values?.[0], mainPrometheusValues);
  },
);

test.each(environments)(
  "the %s reload layer is a common values file that the prometheus component lists after prometheus.yaml, gated on event-push-target through valuesFlags",
  async (environment) => {
    const repository = await loadRepository(environment);
    const prometheus = repository.catalog.components.find(
      ({ name }) => name === "prometheus",
    );
    assert.ok(prometheus, "prometheus is a catalog component");
    assert.ok(prometheus.values?.includes(reloadLayer));
    assert.ok(
      (prometheus.values ?? []).indexOf(reloadLayer) >
        (prometheus.values ?? []).indexOf(mainPrometheusValues),
    );
    assert.equal(prometheus.valuesFlags?.[reloadLayer], pushFlag);
    assert.equal(
      repository.environment.componentValues?.["prometheus"]?.includes(
        reloadLayer,
      ) ?? false,
      false,
    );
  },
);

test.each(environments)(
  "with event-push-target and collector-health-alerts both on, the %s reloader has one rules mount and one watched directory, not a duplicate",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, {
      ...pushOnly,
      [collectorFlag]: true,
    });
    assert.deepEqual(reloaderOf(rendered).extraConfigmapMounts, [
      ruleMountEntry,
    ]);
    assert.deepEqual(reloaderOf(rendered).extraVolumeDirs, [ruleDir]);
  },
);

test.each(environments)(
  "with event-push-target and agentgateway-pod-scrape-rules both on, the %s reloader has one rules mount and one watched directory, not a duplicate",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, {
      ...pushOnly,
      [podRulesFlag]: true,
    });
    assert.deepEqual(reloaderOf(rendered).extraConfigmapMounts, [
      ruleMountEntry,
    ]);
    assert.deepEqual(reloaderOf(rendered).extraVolumeDirs, [ruleDir]);
  },
);
