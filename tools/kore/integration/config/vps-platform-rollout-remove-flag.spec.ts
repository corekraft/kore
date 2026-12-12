import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";

const flag = "platform-rollout-remove";

test("the catalog declares platform-rollout-remove as a feature flag for local, vps and managed-example", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps", "managed-example"]);
});

test("the vps overlay turns platform-rollout-remove off, so the new rollout removal stays dark", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.[flag], false);
});

test("platform-rollout-remove is one of the flags that apply to vps in the loaded manifest", async () => {
  const { flags } = await loadRepository("vps");
  assert.ok(appliedFlags(flags, "vps").includes(flag));
});
