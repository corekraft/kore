import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const nonprodServerConfig =
  "infra/environments/nonprod/values/openbao-server-config.yaml";

async function openbaoComponent() {
  const repository = await loadRepository("nonprod");
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return component;
}

test("the openbao component declares that kore filters its layers by valuesFlags, so the judge may match an overlay layer it gates", async () => {
  const component = await openbaoComponent();
  assert.equal(component.layersFilteredByValuesFlags, true);
});

test("the nonprod server config is gated by the openbao flag in the catalog, so it reaches Helm only while the flag is on", async () => {
  const component = await openbaoComponent();
  assert.equal(component.valuesFlags?.[nonprodServerConfig], "openbao");
});
