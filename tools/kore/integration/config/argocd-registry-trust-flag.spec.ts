import assert from "node:assert/strict";
import { test } from "vitest";
import {
  flagEntry,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";

const flag = "argocd-registry-trust";

test("argocd-registry-trust is a feature for the nonprod and prod overlays only, and requires platform-argocd-delivery", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["nonprod", "prod"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
});

test.each(["nonprod", "prod"])(
  "the %s overlay declares argocd-registry-trust off, so no registry CA reaches Argo CD until a recorded proof turns it on",
  async (environment) => {
    const repository = await loadRepository(environment);
    await validateRepository(repository);
    assert.equal(repository.environment.features?.[flag], false);
  },
);

test("the local and vps overlays declare no argocd-registry-trust, so their platform up is unchanged", async () => {
  const local = await loadRepository("local");
  const vps = await loadRepository("vps");
  assert.equal(local.environment.features?.[flag], undefined);
  assert.equal(vps.environment.features?.[flag], undefined);
});
