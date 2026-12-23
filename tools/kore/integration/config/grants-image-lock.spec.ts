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

test("the local image lock names grants in the same registry as reference, signed by the local key, at a sha256 digest", async () => {
  const entries = (await lock()).entries;
  const grants = entries.grants;
  assert.ok(grants, "the local image lock has a grants entry");
  const registry = entries.reference!.image.replace(/\/reference$/, "");
  assert.equal(grants.image, `${registry}/grants`);
  assert.equal(grants.signer, "local-kore-key");
  assert.match(grants.digest, /^sha256:[a-f0-9]{64}$/);
});

test("the local image lock adds only grants: every other entry keeps its image, digest and signer", async () => {
  const entries = (await lock()).entries;
  assert.deepEqual(Object.keys(entries).sort(), ["grants", "reference"]);
  assert.equal(entries.reference!.signer, "local-kore-key");
  assert.equal(
    entries.reference!.digest,
    "sha256:76eae6c0774b5292f70e3541e57bd8f2b4df2e5f74aacaba258fed9fa894b3bc",
  );
});
