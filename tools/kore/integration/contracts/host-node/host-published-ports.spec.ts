import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "vitest";
import {
  loadRepository,
  validateRepository,
  type Repository,
} from "../../../src/config/index.js";

const flag = "host-published-ports";
const valuesPath = "infra/environments/vps/values/platform-config.yaml";
const unpublishedNodePort = 30099;

type PlatformConfigValues = {
  externalGateway: { service: { nodePort: number } };
};

const scratchRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    scratchRoots
      .splice(0)
      .map((root) => rm(root, { recursive: true, force: true })),
  );
});

async function vpsRepository(root: string, on: boolean): Promise<Repository> {
  const base = await loadRepository("vps");
  return {
    ...base,
    root,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, [flag]: on },
    },
  };
}

async function copyOfRepository(
  mutate?: (values: PlatformConfigValues) => void,
): Promise<string> {
  const { root: realRoot } = await loadRepository("vps");
  const root = await mkdtemp(join(tmpdir(), "host-node-contract-"));
  scratchRoots.push(root);
  await cp(join(realRoot, "infra"), join(root, "infra"), { recursive: true });
  if (mutate) {
    const path = join(root, valuesPath);
    const values = JSON.parse(
      await readFile(path, "utf8"),
    ) as PlatformConfigValues;
    mutate(values);
    await writeFile(path, JSON.stringify(values));
  }
  return root;
}

test("with host-published-ports on, the committed vps overlay validates against the committed host port table", async () => {
  const { root } = await loadRepository("vps");
  await validateRepository(await vpsRepository(root, true));
});

test("with host-published-ports on, a Gateway node port the host port table does not publish is refused by name, naming the key, the values file, the service, and that no host run publishes the table now", async () => {
  const root = await copyOfRepository((values) => {
    values.externalGateway.service.nodePort = unpublishedNodePort;
  });
  await assert.rejects(
    validateRepository(await vpsRepository(root, true)),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      assert.match(
        message,
        new RegExp(
          `kore-platform-config: externalGateway\\.service\\.nodePort ${unpublishedNodePort} in ${valuesPath} is not published for kore-gateway-external in infra/hosts/vps/port-table\\.yaml; publish it in the table, then rerun the check; no host run publishes the table now, because kore-vps expired`,
        ),
      );
      return true;
    },
  );
});

test("with host-published-ports off, the same unpublished Gateway node port passes validation, since the host port table is not read", async () => {
  const root = await copyOfRepository((values) => {
    values.externalGateway.service.nodePort = unpublishedNodePort;
  });
  await validateRepository(await vpsRepository(root, false));
});
