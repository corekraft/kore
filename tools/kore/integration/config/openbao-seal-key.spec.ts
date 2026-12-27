import { expect, test } from "vitest";
import {
  loadOpenBaoSealKeyId,
  loadRepository,
} from "../../src/config/index.js";

const memorySeal = "infra/environments/common/values/openbao-memory-seal.yaml";

test("vps with openbao-snapshots off reads no OpenBao layer, so it carries no seal key id", async () => {
  const repository = await loadRepository("vps");
  expect(repository.openbaoSealKeyId).toBeUndefined();
});

test("vps with openbao-snapshots on reads the seal key id from the OpenBao layers it gives", async () => {
  const repository = await loadRepository("vps");
  const environment = {
    ...repository.environment,
    features: {
      ...repository.environment.features,
      "openbao-snapshots": true,
    },
  };
  const openbao = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  await expect(
    loadOpenBaoSealKeyId(repository.root, environment, openbao),
  ).resolves.toBe("kore-vps-static-seal-1");
});

test.each([
  ["nonprod", undefined],
  ["local", undefined],
])(
  "%s: the seal key id is the one the OpenBao layers the render gives it set",
  async (name, keyId) => {
    const repository = await loadRepository(name);
    expect(repository.openbaoSealKeyId).toBe(keyId);
  },
);

test("the last listed layer that sets the config wins, so a memory-only seal listed after the vps file names its own key", async () => {
  const repository = await loadRepository("vps");
  const environment = {
    ...repository.environment,
    features: {
      ...repository.environment.features,
      openbao: true,
      "openbao-snapshots": true,
    },
    componentValues: {
      ...repository.environment.componentValues,
      openbao: ["infra/environments/vps/values/openbao.yaml", memorySeal],
    },
  };
  const openbao = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  await expect(
    loadOpenBaoSealKeyId(repository.root, environment, openbao),
  ).resolves.toBe("kore-memory-static-seal-1");
});
