import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  findRoot,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import {
  admitted,
  appProject,
  renderDelivery,
} from "../platform-config-delivery-project-support.js";
import { withoutSourceHeaders } from "./golden-source-headers-support.js";

const environments = ["nonprod", "prod", "vps"];

function withCanaryProber(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, "canary-prober": on },
    },
  };
}

for (const environment of environments) {
  test(`with canary-prober off, the AppProject of ${environment} is byte-identical to the one main renders`, async () => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.["canary-prober"], false);
    const { docs } = await renderDelivery(repository);
    const golden = join(
      await findRoot(),
      "tools/kore/integration/config/fixtures/platform-config-delivery-project-flag-off.golden.yaml",
    );
    assert.equal(
      withoutSourceHeaders(appProject(docs)),
      await readFile(golden, "utf8"),
    );
  }, 120_000);
}

function withDatabaseBackups(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, "database-backups": on },
    },
  };
}

for (const environment of environments) {
  test(`with database-backups off, the AppProject of ${environment} is byte-identical to the one main renders, so the BackupRequest CRD whitelist entry adds nothing`, async () => {
    const repository = withDatabaseBackups(
      await loadRepository(environment),
      false,
    );
    const { docs } = await renderDelivery(repository);
    const golden = join(
      await findRoot(),
      "tools/kore/integration/config/fixtures/platform-config-delivery-project-flag-off.golden.yaml",
    );
    assert.equal(
      withoutSourceHeaders(appProject(docs)),
      await readFile(golden, "utf8"),
    );
  }, 120_000);
}

test("the AppProject admits the canary-prober namespace by name only while canary-prober is on, and gains no cluster-scoped kind", async () => {
  for (const environment of environments) {
    const base = await loadRepository(environment);
    const off = admitted(
      appProject((await renderDelivery(withCanaryProber(base, false))).docs),
    );
    const on = admitted(
      appProject((await renderDelivery(withCanaryProber(base, true))).docs),
    );
    assert.ok(!off.destinations.includes("canary-prober"), environment);
    assert.deepEqual(
      [...on.destinations].sort(),
      [...off.destinations, "canary-prober"].sort(),
      environment,
    );
    assert.deepEqual(on.clusterKinds, off.clusterKinds, environment);
    assert.doesNotMatch(on.whitelist, /"\*"/, environment);
  }
}, 600_000);
