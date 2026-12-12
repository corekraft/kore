import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));

async function readRepositoryFile(path: string): Promise<string> {
  return readFile(`${repositoryRoot}${path}`, "utf8");
}

function exportedString(source: string, name: string): string | undefined {
  const pattern = new RegExp(`^export const ${name} = "([^"]+)";$`, "m");
  return pattern.exec(source)?.[1];
}

async function chartFreshnessNamespace(): Promise<string | undefined> {
  const values = await readRepositoryFile(
    "infra/charts/platform-config/values.yaml",
  );
  return /^backupJobs:\n(?:  .*\n)*?  freshnessNamespace: (\S+)$/m.exec(
    values,
  )?.[1];
}

test("the freshness namespace has one name in the platform-config chart values, the backup records and the chart delivery", async () => {
  const chart = await chartFreshnessNamespace();
  const records = exportedString(
    await readRepositoryFile("tools/kore/src/cluster/backup-records.ts"),
    "freshnessNamespace",
  );
  const delivery = exportedString(
    await readRepositoryFile("tools/kore/src/config/chart-delivery.ts"),
    "backupFreshnessNamespace",
  );
  assert.ok(
    chart,
    "backupJobs.freshnessNamespace is missing from the platform-config values",
  );
  assert.ok(records, "freshnessNamespace is missing from the backup records");
  assert.ok(
    delivery,
    "backupFreshnessNamespace is missing from the chart delivery",
  );
  assert.equal(records, chart);
  assert.equal(delivery, chart);
});
