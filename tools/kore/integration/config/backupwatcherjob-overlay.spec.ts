import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const backupWatcherJobFile = /backupwatcherjob/i;

async function filesUnder(directory: string): Promise<string[]> {
  return readdir(directory, { recursive: true });
}

function isRepositoryDirectory(source: string | undefined): source is string {
  return source !== undefined && source.startsWith("infra/");
}

test("the backup watcher Job template and suite are not files an install component applies", async () => {
  const root = await findRoot();
  const repository = await loadRepository("local", root);
  const applied: string[] = [];
  for (const component of repository.catalog.components) {
    if (
      component.kind !== "manifest" ||
      !isRepositoryDirectory(component.source)
    ) {
      continue;
    }
    for (const file of await filesUnder(join(root, component.source))) {
      applied.push(`${component.name}: ${component.source}/${file}`);
    }
  }
  expect(applied.filter((entry) => backupWatcherJobFile.test(entry))).toEqual(
    [],
  );
});

test("the backup watcher Job template is kept under the gatekeeper tests", async () => {
  const root = await findRoot();
  const files = await filesUnder(join(root, "infra/policies/gatekeeper/tests"));
  expect(files).toContain("templates/korebackupwatcherjob.yaml");
});

test("no overlay names the backup watcher Job rule, so no overlay render changes", async () => {
  const root = await findRoot();
  const environments = join(root, "infra/environments");
  const named: string[] = [];
  for (const file of await filesUnder(environments)) {
    const text = await readFile(join(environments, file), "utf8").catch(
      () => "",
    );
    if (backupWatcherJobFile.test(text)) {
      named.push(file);
    }
  }
  expect(named).toEqual([]);
});
