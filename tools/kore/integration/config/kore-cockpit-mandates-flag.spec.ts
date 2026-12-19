import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

test("kore-cockpit-mandates is a feature flag that applies to local and nonprod", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, "kore-cockpit-mandates");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "nonprod"]);
});

test("the nonprod overlay sets kore-cockpit-mandates on, and it passes validation", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(
    repository.environment.features?.["kore-cockpit-mandates"],
    true,
  );
  assert.equal(await rejectionOf(repository), "");
});
