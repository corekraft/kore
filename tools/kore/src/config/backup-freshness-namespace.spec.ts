import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { backupFreshnessNamespace } from "./chart-delivery.js";
import { findRoot } from "./config.js";

async function readRepositoryFile(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function chartFreshnessNamespace(): Promise<string | undefined> {
  const values = await readRepositoryFile(
    "infra/charts/platform-config/values.yaml",
  );
  return /^backupJobs:\n(?:  .*\n)*?  freshnessNamespace: (\S+)$/m.exec(
    values,
  )?.[1];
}

async function backupRecordsFreshnessNamespace(): Promise<string | undefined> {
  const records = await readRepositoryFile(
    "tools/kore/src/cluster/backup-records.ts",
  );
  return /^export const freshnessNamespace = "([^"]+)";$/m.exec(records)?.[1];
}

test("the freshness namespace has one name in the platform-config chart values, the backup records and the chart delivery", async () => {
  const chart = await chartFreshnessNamespace();
  const records = await backupRecordsFreshnessNamespace();
  assert.ok(
    chart,
    "backupJobs.freshnessNamespace is missing from the platform-config values",
  );
  assert.ok(records, "freshnessNamespace is missing from the backup records");
  assert.equal(records, chart);
  assert.equal(backupFreshnessNamespace, chart);
});
