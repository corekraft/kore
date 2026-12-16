import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot, loadServiceRecords } from "../../src/config/index.js";

const catalogPath = "tools/kore/src/config/service-plans.txt";

async function catalogLines(root: string): Promise<[string, string][]> {
  const text = await readFile(join(root, catalogPath), "utf8");
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line): [string, string] => {
      const [name = "", plan = ""] = line.trim().split(/\s+/);
      return [name, plan];
    });
}

async function registeredServiceNames(root: string): Promise<Set<string>> {
  const names = new Set<string>();
  const entries = await readdir(join(root, "infra/environments"), {
    withFileTypes: true,
  });
  for (const entry of entries.filter((item) => item.isDirectory())) {
    for (const record of await loadServiceRecords(root, entry.name)) {
      names.add(record.name);
    }
  }
  return names;
}

test("each service named in the plan catalog is a registered service record", async () => {
  const root = await findRoot();
  const names = await registeredServiceNames(root);
  const unknown = (await catalogLines(root))
    .map(([name]) => name)
    .filter((name) => !names.has(name));
  expect(unknown).toEqual([]);
});

test("each plan file the plan catalog names exists in infra/plans", async () => {
  const root = await findRoot();
  const plans = new Set(await readdir(join(root, "infra/plans")));
  const missing = (await catalogLines(root))
    .map(([, plan]) => plan)
    .filter((plan) => !plans.has(plan));
  expect(missing).toEqual([]);
});
