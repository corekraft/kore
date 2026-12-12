import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("undercurrent-delivery is a feature flag for local, vps, nonprod and prod, requires platform-argocd-delivery, and is on in local and off in vps, nonprod and prod", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, "undercurrent-delivery");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps", "nonprod", "prod"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.["undercurrent-delivery"], true);
  for (const name of ["vps", "nonprod", "prod"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["undercurrent-delivery"],
      false,
      name,
    );
  }
  const managed = await loadRepository("managed-example");
  assert.equal(
    managed.environment.features?.["undercurrent-delivery"],
    undefined,
    "managed-example",
  );
});
