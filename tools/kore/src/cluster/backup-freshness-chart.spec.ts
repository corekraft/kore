import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../config/index.js";
import { freshnessNamespace } from "./backup-records.js";

const chartDirectory = "infra/charts/platform-config";

async function chartFile(name: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, chartDirectory, name), "utf8");
}

test("the platform-config chart sets backupJobs.freshnessNamespace to the freshness namespace the records module names", async () => {
  const values = await chartFile("values.yaml");
  const declared = values.match(/^ {2}freshnessNamespace: (\S+)$/m)?.[1];

  expect(declared).toBe(freshnessNamespace);
});

test("the freshness Namespace the chart creates takes its name from backupJobs.freshnessNamespace, not from a second literal", async () => {
  const template = await chartFile("templates/backup-freshness.yaml");
  const namespaceBlock = template.match(
    /kind: Namespace\nmetadata:\n {2}name: (.+)\n/,
  )?.[1];

  expect(template).toContain(
    `$namespace := required "backupJobs.freshnessNamespace must be set`,
  );
  expect(template).toContain(".Values.backupJobs.freshnessNamespace }}");
  expect(namespaceBlock).toBe("{{ $namespace }}");
});
