import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import {
  backupJobNamespace,
  freshnessNamespace,
} from "../../src/cluster/index.js";
import { admissionGate } from "../../src/platform/index.js";

function withoutFlag(repository: Repository, flag: string): Repository {
  const features = { ...repository.environment.features };
  delete features[flag];
  return {
    ...repository,
    environment: { ...repository.environment, features },
  };
}

function renderedGates(repository: Repository): string {
  return JSON.stringify([
    admissionGate(repository, "closed"),
    admissionGate(repository, "open"),
  ]);
}

test("the backup names the gate lists are the platform-config chart's backupJobs namespace and freshness namespace", async () => {
  const values = await readFile(
    new URL(
      "../../../../infra/charts/platform-config/values.yaml",
      import.meta.url,
    ),
    "utf8",
  );
  const chartNamespace = /^backupJobs:\n(?:  .*\n)*?  namespace: (\S+)$/m.exec(
    values,
  )?.[1];
  const chartFreshness =
    /^backupJobs:\n(?:  .*\n)*?  freshnessNamespace: (\S+)$/m.exec(values)?.[1];

  assert.equal(backupJobNamespace, chartNamespace);
  assert.equal(freshnessNamespace, chartFreshness);
});

test.each(["nonprod", "prod"])(
  "with database-backups off in %s, the admission gate renders the same as with the flag absent, and lists no backup namespace",
  async (environment) => {
    const off = await loadRepository(environment);
    assert.equal(off.environment.features?.["database-backups"], false);

    const absent = withoutFlag(off, "database-backups");
    assert.equal(renderedGates(off), renderedGates(absent));

    const names = admissionGate(off, "closed").spec.parameters
      .platformNamespaces;
    assert.deepEqual(
      names.filter((name) =>
        [backupJobNamespace, freshnessNamespace].includes(name),
      ),
      [],
    );
  },
);
