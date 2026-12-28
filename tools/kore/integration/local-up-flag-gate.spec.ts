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

test("local up skips grants on the real local overlay, because grants-service gates apps/grants/** and is off there", async () => {
  const base = await loadRepository("local");
  expect(
    base.flags.flags.find((entry) => entry.name === "grants-service"),
  ).toMatchObject({ gates: ["apps/grants/**"] });
  expect(base.environment.features?.["grants-service"]).toBe(false);

  await mkdir(join(base.root, ".kore/tmp"), { recursive: true });
  const root = await mkdtemp(join(base.root, ".kore/tmp/local-up-flag-gate-"));
  try {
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

    await localUp({ ...base, root }, runner, dependencies);

    expect(built).toEqual(["reference"]);
    expect(deployed).toEqual(["reference"]);
    expect(stderr.mock.calls).toEqual([
      [
        "local up skips grants: its feature flag grants-service gates apps/grants/** and is off in the local environment. Turn grants-service on in infra/environments/local/environment.yaml to build and deploy grants.\n",
      ],
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
