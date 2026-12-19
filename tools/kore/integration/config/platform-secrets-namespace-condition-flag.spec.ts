import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

test("platform-secrets-namespace-condition is a feature flag that applies to local, vps and managed-example, and to neither nonprod nor prod", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, "platform-secrets-namespace-condition");
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps", "managed-example"]);
});

test("no overlay, prod included, turns platform-secrets-namespace-condition on, and each passes validation", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);
    assert.notEqual(
      repository.environment.features?.["platform-secrets-namespace-condition"],
      true,
      name,
    );
    assert.equal(await rejectionOf(repository), "", name);
  }
});
