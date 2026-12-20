import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function lock(): Promise<{
  authorizedSigners: string[];
  entries: Record<string, { image: string; digest: string; signer: string }>;
}> {
  const text = await readFile(
    join(await findRoot(), "infra/catalog/images.lock.json"),
    "utf8",
  );
  return JSON.parse(text);
}

test("the local image lock names grants at the local registry image, signed by the local key, at a sha256 digest", async () => {
  const entry = (await lock()).entries.grants;
  assert.ok(entry, "the local image lock has a grants entry");
  assert.equal(entry.image, "registry.kore.local:30500/grants");
  assert.equal(entry.signer, "local-kore-key");
  assert.match(entry.digest, /^sha256:[a-f0-9]{64}$/);
});

test("the local image lock adds only grants: every other entry keeps its image, digest and signer", async () => {
  const entries = (await lock()).entries;
  assert.deepEqual(Object.keys(entries).sort(), ["grants", "reference"]);
  assert.deepEqual(entries.reference, {
    image: "registry.kore.local:30500/reference",
    digest:
      "sha256:76eae6c0774b5292f70e3541e57bd8f2b4df2e5f74aacaba258fed9fa894b3bc",
    signer: "local-kore-key",
  });
});
