import assert from "node:assert/strict";
import { test } from "vitest";
import {
  flagEntry,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";

const flag = "argocd-core-sync-waves";

test("argocd-core-sync-waves is a feature for the nonprod and prod overlays only, and requires platform-argocd-delivery", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["nonprod", "prod"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
});

test.each(["nonprod", "prod"])(
  "the %s overlay declares argocd-core-sync-waves off, so the release order is never handed over",
  async (environment) => {
    const repository = await loadRepository(environment);
    await validateRepository(repository);
    assert.equal(repository.environment.features?.[flag], false);
  },
);

test("the vps overlay declares no argocd-core-sync-waves, so kore-vps is not changed by this flag", async () => {
  const repository = await loadRepository("vps");
  assert.equal(repository.environment.features?.[flag], undefined);
});
