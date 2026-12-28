import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";
import { localUp } from "../../src/local/index.js";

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

test("the local image lock names grants in the same registry as reference, signed by the local key, with a digest of sha256 shape only", async () => {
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

test("kore local up deploys the built grants digest and never the committed placeholder", async () => {
  const committed = (await lock()).entries.grants!.digest;
  const built = `sha256:${"b".repeat(64)}`;
  const base = await loadRepository("local");
  const root = await mkdtemp(join(tmpdir(), "kore-grants-local-up-"));
  const deployed = new Map<string, string>();
  try {
    await mkdir(join(root, "infra/catalog"), { recursive: true });
    await copyFile(
      join(base.root, "infra/catalog/images.lock.json"),
      join(root, "infra/catalog/images.lock.json"),
    );
    await localUp({ ...base, root }, {} as never, {
      platformUp: async () => undefined,
      syncSecrets: async () => 0,
      pruneImageTags: async () => undefined,
      pruneRegistryTags: async () => undefined,
      buildImage: async (_repository, _runner, name) =>
        ({
          image: {
            reference: `registry.test/${name}@${built}`,
            digest: built,
            signer: "local-kore-key",
          },
          publicKey: "public key",
        }) as never,
      appUp: async (_repository, _runner, name, image) => {
        deployed.set(name, image!.digest);
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  assert.equal(deployed.get("grants"), built);
  assert.deepEqual([...new Set(deployed.values())], [built]);
  assert.ok(
    ![...deployed.values()].includes(committed),
    "the committed placeholder digest reached an application",
  );
});
