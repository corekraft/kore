import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  backupJobNamespace,
  freshnessNamespace,
} from "../../src/cluster/index.js";
import { admissionGate } from "../../src/platform/index.js";

const mainRenders: Record<string, string> = {
  nonprod: "a8e0b8b07ee165480a7df3de666e4316de2b9bd9e5c5e4c7101dc5d06b7cb453",
  prod: "629bfbb6d4c4aa14774883441c51fde30791b4e9e6f76092087e799d7690a72b",
};

async function gateHash(environment: string): Promise<string> {
  const repository = await loadRepository(environment);
  const rendered = JSON.stringify([
    admissionGate(repository, "closed"),
    admissionGate(repository, "open"),
  ]);
  return createHash("sha256").update(rendered).digest("hex");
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
  "with database-backups off in %s, the admission gate renders byte-identical to main",
  async (environment) => {
    const repository = await loadRepository(environment);
    assert.equal(repository.environment.features?.["database-backups"], false);
    assert.equal(await gateHash(environment), mainRenders[environment]);
  },
);
