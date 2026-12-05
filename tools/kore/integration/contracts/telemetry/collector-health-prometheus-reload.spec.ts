import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { componentValues, loadRepository } from "../../../src/config/index.js";

const collectorFlag = "collector-health-alerts";
const podRules = "agentgateway-pod-scrape-rules";
const reloadLayer =
  "infra/environments/common/values/prometheus-collector-health-reload.yaml";
const ruleDir = "/etc/kore/rules";
const ruleMountEntry = {
  name: "kore-prometheus-rules",
  mountPath: ruleDir,
  configMap: "kore-prometheus-rules",
  readOnly: true,
};
const mainPrometheusValues = "infra/environments/common/values/prometheus.yaml";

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

const reloaderOf = (rendered: Json): Json =>
  ((rendered.configmapReload as Json | undefined)?.prometheus as
    Json | undefined) ?? {};

test.each(["local", "vps"])(
  "with collector-health-alerts on, the %s config reloader mounts kore-prometheus-rules and watches /etc/kore/rules, so a flag flip reloads Prometheus",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, {
      [collectorFlag]: true,
    });
    assert.deepEqual(reloaderOf(rendered).extraConfigmapMounts, [
      ruleMountEntry,
    ]);
    assert.deepEqual(reloaderOf(rendered).extraVolumeDirs, [ruleDir]);
  },
);

test.each(["local", "vps"])(
  "with collector-health-alerts off, the %s prometheus values hold no reloader rules mount, as on main",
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
        features: {
          ...repository.environment.features,
          [collectorFlag]: false,
        },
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
    const rendered = await renderedPrometheus(environment, {
      [collectorFlag]: false,
    });
    assert.equal(reloaderOf(rendered).extraConfigmapMounts, undefined);
    assert.equal(reloaderOf(rendered).extraVolumeDirs, undefined);
  },
);

test.each(["local", "vps"])(
  "with collector-health-alerts and agentgateway-pod-scrape-rules both on, the %s reloader has one rules mount and one watched directory, not a duplicate",
  async (environment) => {
    const rendered = await renderedPrometheus(environment, {
      [collectorFlag]: true,
      [podRules]: true,
    });
    assert.deepEqual(reloaderOf(rendered).extraConfigmapMounts, [
      ruleMountEntry,
    ]);
    assert.deepEqual(reloaderOf(rendered).extraVolumeDirs, [ruleDir]);
  },
);

test.each(["local", "vps"])(
  "the %s reloader layer is a common values file that prometheus lists in the catalog and gates on collector-health-alerts, so no environment file names it",
  async (environment) => {
    const repository = await loadRepository(environment);
    const prometheus = repository.catalog.components.find(
      ({ name }) => name === "prometheus",
    );
    assert.ok(prometheus, "prometheus is a catalog component");
    assert.ok(prometheus.values?.includes(reloadLayer));
    assert.equal(prometheus.valuesFlags?.[reloadLayer], collectorFlag);
    assert.equal(
      repository.environment.componentValues?.["prometheus"]?.includes(
        reloadLayer,
      ) ?? false,
      false,
    );
  },
);
