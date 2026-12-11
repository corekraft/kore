import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { vpsAppliedFlags } from "./flag-manifest-support.js";

const flag = "platform-rollout-shadow";

test("the catalog declares platform-rollout-shadow as a vps feature flag and no other environment", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["vps"]);
});

test("the vps overlay turns platform-rollout-shadow off, so the shadow rollout timer stays dark", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.[flag], false);
});

test("platform-rollout-shadow is one of the vps applied flags the flag manifest asserts", () => {
  assert.ok(vpsAppliedFlags.includes(flag));
});
