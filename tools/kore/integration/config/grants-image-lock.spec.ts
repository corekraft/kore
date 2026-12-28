import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { resolveImage } from "../../src/app/image-source.js";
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

test("kore local up deploys the built grants digest and never the committed placeholder, with the grants-service flag on in memory", async () => {
  const committed = (await lock()).entries.grants!.digest;
  const built = `sha256:${"b".repeat(64)}`;
  const base = await loadRepository("local");
  const flagOn = {
    ...base.environment,
    features: { ...base.environment.features, "grants-service": true },
  };
  const root = await mkdtemp(join(tmpdir(), "kore-grants-local-up-"));
  const deployed = new Map<string, string>();
  try {
    await mkdir(join(root, "infra/catalog"), { recursive: true });
    await copyFile(
      join(base.root, "infra/catalog/images.lock.json"),
      join(root, "infra/catalog/images.lock.json"),
    );
    await localUp({ ...base, root, environment: flagOn }, {} as never, {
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

test("kore app up refuses the grants entry of the committed lock in every environment folder: its signer is the local key, not release automation", async () => {
  const environments = await readdir(
    join(await findRoot(), "infra/environments"),
    {
      withFileTypes: true,
    },
  );
  const names = environments
    .filter(
      (folder) =>
        folder.isDirectory() &&
        existsSync(join(folder.parentPath, folder.name, "environment.yaml")),
    )
    .map((folder) => folder.name);
  assert.ok(
    names.includes("local") && names.includes("prod"),
    "the environment folders include local and prod",
  );
  for (const name of names) {
    const repository = await loadRepository(name);
    await assert.rejects(
      resolveImage(repository, "grants", undefined, undefined),
      /not release automation/,
      `kore app up did not refuse the grants entry in the ${name} environment`,
    );
  }
});
