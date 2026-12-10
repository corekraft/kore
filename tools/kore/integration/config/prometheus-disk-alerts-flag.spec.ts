import assert from "node:assert/strict";
import { test } from "vitest";
import {
  componentValues,
  loadRepository,
  readinessGatedOff,
} from "../../src/config/index.js";

const flag = "prometheus-disk-alerts";
const overlays = ["local", "vps", "managed-example"] as const;
const layer = "infra/environments/vps/values/prometheus-disk-alerts.yaml";
const base = "infra/environments/vps/values/prometheus.yaml";
const configMap = "configmap/kore-prometheus-disk-rules";

test.each(overlays)(
  "the %s overlay declares the disk alerts flag off",
  async (name) => {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], false);
  },
);

test("the vps Prometheus values take the disk layer after prometheus.yaml, and only while the flag is on", async () => {
  const repository = await loadRepository("vps");
  const prometheus = repository.catalog.components.find(
    ({ name }) => name === "prometheus",
  );
  assert.ok(prometheus, "prometheus is a catalog component");
  assert.equal(prometheus.valuesFlags?.[layer], flag);

  const layers = repository.environment.componentValues?.["prometheus"] ?? [];
  assert.ok(layers.indexOf(layer) > layers.indexOf(base));

  const off = {
    ...repository,
    environment: { ...repository.environment, features: { [flag]: false } },
  };
  const on = {
    ...repository,
    environment: { ...repository.environment, features: { [flag]: true } },
  };
  assert.equal(componentValues(off, prometheus).includes(layer), false);
  assert.equal(componentValues(on, prometheus).includes(layer), true);
});

const reloadLayer = "infra/environments/vps/values/prometheus-disk-reload.yaml";
const dataPlaneReloadLayer =
  "infra/environments/vps/values/prometheus-data-plane-reload.yaml";

test("the vps disk reload layer is a values layer that only prometheus-disk-alerts applies, after the data-plane reload layer", async () => {
  const repository = await loadRepository("vps");
  const prometheus = repository.catalog.components.find(
    ({ name }) => name === "prometheus",
  );
  assert.ok(prometheus, "prometheus is a catalog component");
  assert.equal(prometheus.valuesFlags?.[reloadLayer], flag);

  const layers = repository.environment.componentValues?.["prometheus"] ?? [];
  assert.ok(layers.indexOf(reloadLayer) > layers.indexOf(dataPlaneReloadLayer));

  const off = {
    ...repository,
    environment: { ...repository.environment, features: { [flag]: false } },
  };
  const on = {
    ...repository,
    environment: { ...repository.environment, features: { [flag]: true } },
  };
  assert.equal(componentValues(off, prometheus).includes(reloadLayer), false);
  assert.equal(componentValues(on, prometheus).includes(reloadLayer), true);
});

test("the disk ConfigMap's readiness is waited on only while the flag is on", async () => {
  const repository = await loadRepository("local");
  const component = repository.catalog.components.find(
    ({ name }) => name === "kore-observability-config",
  );
  assert.ok(component, "kore-observability-config is a catalog component");
  assert.ok(component.readiness?.includes(configMap));
  assert.equal(
    readinessGatedOff({ features: { [flag]: false } }, component, configMap),
    true,
  );
  assert.equal(
    readinessGatedOff({ features: { [flag]: true } }, component, configMap),
    false,
  );
});
