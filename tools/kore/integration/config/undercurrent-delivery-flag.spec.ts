import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("undercurrent-delivery is a feature flag for local alone, requires platform-argocd-delivery, and is declared off in the local overlay only", async () => {
  const { environment, flags } = await loadRepository("local");
  assert.equal(environment.features?.["undercurrent-delivery"], false);
  const entry = flagEntry(flags, "undercurrent-delivery");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
  for (const name of ["vps", "managed-example"]) {
    const other = await loadRepository(name);
    assert.equal(
      other.environment.features?.["undercurrent-delivery"],
      undefined,
      name,
    );
  }
});
