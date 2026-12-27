import { expect, test } from "vitest";
import {
  loadOpenBaoSealKeyId,
  loadRepository,
} from "../../src/config/index.js";

const memorySeal = "infra/environments/common/values/openbao-memory-seal.yaml";

test.each([
  ["vps", "kore-vps-static-seal-1"],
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
    features: { ...repository.environment.features, openbao: true },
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
