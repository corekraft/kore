import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { loadRepository } from "../src/config/index.js";
import { localUp } from "../src/local/index.js";
import type { Runner } from "../src/runtime/index.js";
import { lockRegistryHost } from "../src/platform-domain.fixtures.js";

type LocalDependencies = Parameters<typeof localUp>[2];

const sha = (letter: string) => `sha256:${letter.repeat(64)}`;

afterEach(() => {
  vi.restoreAllMocks();
});

async function writeLock(root: string): Promise<void> {
  await mkdir(join(root, "infra/catalog"), { recursive: true });
  await writeFile(
    join(root, "infra/catalog/images.lock.json"),
    JSON.stringify({
      version: 1,
      authorizedSigners: ["local-kore-key"],
      entries: {
        grants: {
          image: `${lockRegistryHost}/grants`,
          digest: sha("c"),
          signer: "local-kore-key",
        },
        reference: {
          image: `${lockRegistryHost}/reference`,
          digest: sha("a"),
          signer: "local-kore-key",
        },
      },
    }),
  );
}

async function runLocalUpWithGrantsFlag(grantsService: boolean) {
  const base = await loadRepository("local");
  await mkdir(join(base.root, ".kore/tmp"), { recursive: true });
  const root = await mkdtemp(join(base.root, ".kore/tmp/local-up-flag-gate-"));
  try {
    await writeLock(root);
    const built: string[] = [];
    const deployed: string[] = [];
    const runner: Runner = {
      run: async () => ({ stdout: "", stderr: "", code: 0 }),
    };
    const dependencies: LocalDependencies = {
      platformUp: async () => undefined as never,
      syncSecrets: async () => 0,
      pruneImageTags: async () => undefined,
      pruneRegistryTags: async () => undefined,
      buildImage: async (_repository, _runner, name, entry) => {
        built.push(name);
        return {
          image: {
            reference: `${entry.image}@${entry.digest}`,
            digest: entry.digest,
            signer: entry.signer,
          },
          publicKey: join(root, "local-signing.pub"),
        };
      },
      appUp: async (_repository, _runner, name) => {
        deployed.push(name);
      },
    };
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const repository = {
      ...base,
      root,
      environment: {
        ...base.environment,
        features: {
          ...base.environment.features,
          "grants-service": grantsService,
        },
      },
    };

    await localUp(repository, runner, dependencies);

    return {
      built,
      deployed,
      stderr: stderr.mock.calls,
    };
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("local up gates grants on the real flag catalog: grants-service gates apps/grants/** there", async () => {
  const base = await loadRepository("local");

  expect(
    base.flags.flags.find((entry) => entry.name === "grants-service"),
  ).toMatchObject({ gates: ["apps/grants/**"] });
});

test("local up skips grants when the loaded grants-service flag is off: it builds and deploys only reference, and stderr names the app and the flag", async () => {
  const { built, deployed, stderr } = await runLocalUpWithGrantsFlag(false);

  expect(built).toEqual(["reference"]);
  expect(deployed).toEqual(["reference"]);
  expect(stderr).toEqual([
    [
      "local up skips grants: its feature flag grants-service gates apps/grants/** and is off in the local environment. The flag goes on only through its activation with harness flag activate, never through a hand edit of the environment file, so grants builds and deploys after that activation.\n",
    ],
  ]);
});

test("local up builds and deploys grants last when the loaded grants-service flag is on, and says nothing on stderr", async () => {
  const { built, deployed, stderr } = await runLocalUpWithGrantsFlag(true);

  expect(built).toEqual(["reference", "grants"]);
  expect(deployed).toEqual(["reference", "grants"]);
  expect(stderr).toEqual([]);
});
