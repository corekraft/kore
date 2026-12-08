import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("undercurrent-delivery is a feature flag for local, vps and managed-example, requires platform-argocd-delivery, and is declared off in every overlay", async () => {
  for (const name of ["local", "vps", "managed-example"]) {
    const { environment, flags } = await loadRepository(name);
    assert.equal(environment.features?.["undercurrent-delivery"], false, name);
    const entry = flagEntry(flags, "undercurrent-delivery");
    assert.equal(entry?.kind, "feature", name);
    assert.deepEqual(entry?.applies, ["local", "vps", "managed-example"], name);
    assert.deepEqual(entry?.requires, ["platform-argocd-delivery"], name);
  }
});
