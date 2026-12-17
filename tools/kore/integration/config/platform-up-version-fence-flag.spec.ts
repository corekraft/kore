import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";

const flag = "platform-up-version-fence";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

test("the catalog declares platform-up-version-fence as a feature flag for every overlay", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, overlays);
});

test("each overlay turns platform-up-version-fence off, so platform up runs as before", async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], false, name);
  }
});

test("platform-up-version-fence is one of the flags that apply to nonprod in the loaded manifest", async () => {
  const { flags } = await loadRepository("nonprod");
  assert.ok(appliedFlags(flags, "nonprod").includes(flag));
});
