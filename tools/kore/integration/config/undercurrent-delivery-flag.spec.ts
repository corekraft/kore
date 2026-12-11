import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("undercurrent-delivery is a feature flag for local and vps, requires platform-argocd-delivery, and is on in local and off in vps", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, "undercurrent-delivery");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.["undercurrent-delivery"], true);
  const vps = await loadRepository("vps");
  assert.equal(vps.environment.features?.["undercurrent-delivery"], false);
  const managed = await loadRepository("managed-example");
  assert.equal(
    managed.environment.features?.["undercurrent-delivery"],
    undefined,
    "managed-example",
  );
});
