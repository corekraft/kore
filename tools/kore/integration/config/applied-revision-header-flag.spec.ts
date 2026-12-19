import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

test("applied-revision-header is a feature flag that applies to nonprod and prod only", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, "applied-revision-header");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["nonprod", "prod"]);
});

test("the nonprod and prod overlays set applied-revision-header off, and each passes validation", async () => {
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["applied-revision-header"],
      false,
      name,
    );
    assert.equal(await rejectionOf(repository), "", name);
  }
});
