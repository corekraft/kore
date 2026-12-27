import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { expect, test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const folder = "infra/policies/gatekeeper-backup-watcher";
const template = `${folder}/templates/korebackupwatcherjob.yaml`;
const constraint = `${folder}/constraints/backupwatcherjob.yaml`;
const suiteTemplate = "infra/policies/gatekeeper/tests/templates/korebackupwatcherjob.yaml";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)));
}

test("the backup watcher Job folder holds one template and one dryrun constraint", async () => {
  const root = await findRoot();
  const files = (await filesUnder(join(root, folder))).sort();
  assert.deepEqual(files, [
    "constraints/backupwatcherjob.yaml",
    "templates/korebackupwatcherjob.yaml",
  ]);
});

test("the backup watcher Job constraint enforces in dryrun, so it admits every Job", async () => {
  const text = await read(constraint);
  assert.match(
    text,
    /^\s*enforcementAction:\s*dryrun\s*$/m,
    `${constraint} must set enforcementAction: dryrun until the promotion procedure moves it to deny`,
  );
});

test("the backup watcher Job constraint allows only the image that the approved-images pin records for kore-backup", async () => {
  const repository = await loadRepository("local");
  const pin = repository.approved.images.find(({ name }) => name === "kore-backup");
  assert.ok(
    pin,
    "approved-images.yaml has no kore-backup entry: pin the kore-backup digest there first",
  );
  const text = await read(constraint);
  const images = [...text.matchAll(/^\s*-\s+(\S+@sha256:\S+)\s*$/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(
    images,
    [pin.image],
    `${constraint} images must equal the kore-backup pin in infra/catalog/approved-images.yaml: copy ${pin.image}`,
  );
});

test("the backup watcher Job constraint requires the ServiceAccount of the daily backup CronJob", async () => {
  const values = await read("infra/charts/platform-config/values.yaml");
  const daily = values.match(/^\s*dailyCronJob:\s*(\S+)\s*$/m)?.[1];
  assert.ok(
    daily,
    "infra/charts/platform-config/values.yaml has no backupJobs.dailyCronJob",
  );
  const text = await read(constraint);
  assert.equal(
    text.match(/^\s*serviceAccountName:\s*(\S+)\s*$/m)?.[1],
    daily,
    `${constraint} serviceAccountName must equal backupJobs.dailyCronJob in infra/charts/platform-config/values.yaml`,
  );
});

test("the installed template is the same file that the gator suite tests", async () => {
  expect(await read(template)).toBe(await read(suiteTemplate));
});

test("no install component, chart, overlay or catalog file names the backup watcher Job folder, so no overlay render changes", async () => {
  const root = await findRoot();
  const infra = await filesUnder(join(root, "infra"));
  const named: string[] = [];
  for (const file of infra) {
    if (file.startsWith("policies/gatekeeper-backup-watcher") || file.startsWith("plans/")) {
      continue;
    }
    const text = await readFile(join(root, "infra", file), "utf8").catch(() => "");
    if (text.includes("gatekeeper-backup-watcher")) {
      named.push(file);
    }
  }
  assert.deepEqual(
    named,
    [],
    "an install component, chart, overlay or catalog file names gatekeeper-backup-watcher: remove the reference, because no install component may apply this folder yet",
  );
});
