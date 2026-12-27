import assert from "node:assert/strict";
import { expect, test } from "vitest";
import {
  loadOpenBaoSealKeyId,
  loadRepository,
  type Component,
  type Repository,
} from "../../src/config/index.js";

const memorySeal = "infra/environments/common/values/openbao-memory-seal.yaml";

function openbaoOf(repository: Repository): Component {
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return component;
}

test("vps: the seal key id is the current_key_id of the last layer that sets the OpenBao config", async () => {
  const repository = await loadRepository("vps");
  expect(repository.openbaoSealKeyId).toBe("kore-vps-static-seal-1");
});

test("nonprod: no layer the render gives OpenBao sets a seal key id", async () => {
  const repository = await loadRepository("nonprod");
  expect(repository.openbaoSealKeyId).toBeUndefined();
});

test("local: no layer the render gives OpenBao sets a seal key id", async () => {
  const repository = await loadRepository("local");
  expect(repository.openbaoSealKeyId).toBeUndefined();
});

test("the last listed layer that sets the config wins, so a memory-only seal listed after the vps file names its own key", async () => {
  const repository = await loadRepository("vps");
  const environment = {
    ...repository.environment,
    features: { ...repository.environment.features, openbao: true },
    componentValues: {
      ...repository.environment.componentValues,
      openbao: ["infra/environments/vps/values/openbao.yaml", memorySeal],
    },
  };
  await expect(
    loadOpenBaoSealKeyId(repository.root, environment, openbaoOf(repository)),
  ).resolves.toBe("kore-memory-static-seal-1");
});
