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

test("the observability config chart reads the disk alert thresholds from the Signals values file, in every overlay", async () => {
  const alerts = "infra/observability/config/values-alerts.yaml";
  for (const name of ["local", "vps"] as const) {
    const repository = await loadRepository(name);
    const component = repository.catalog.components.find(
      (item) => item.name === "kore-observability-config",
    );
    assert.ok(component, "kore-observability-config is a catalog component");
    assert.deepEqual(componentValues(repository, component), [alerts]);
  }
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
