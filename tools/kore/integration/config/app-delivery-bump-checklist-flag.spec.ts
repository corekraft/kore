import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

test("app-delivery-bump-checklist is a feature flag that applies to nonprod and prod only", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, "app-delivery-bump-checklist");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["nonprod", "prod"]);
});

test("the nonprod overlay sets app-delivery-bump-checklist on and the prod overlay sets it off, and each passes validation", async () => {
  const wanted: Record<string, boolean> = { nonprod: true, prod: false };
  for (const name of Object.keys(wanted)) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["app-delivery-bump-checklist"],
      wanted[name],
      name,
    );
    assert.equal(await rejectionOf(repository), "", name);
  }
});
