import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const checkedOut = "a".repeat(40);
const shared = "b".repeat(40);
const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/o/fe",
    digest: `sha256:${"1".repeat(64)}`,
  },
  "kotlin-bff": {
    image: "ghcr.io/o/bff",
    digest: `sha256:${"2".repeat(64)}`,
  },
});

async function delivery(
  sharedVersion?: string,
  extra: string[] = [],
): Promise<string> {
  const root = await findRoot();
  const args = [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${checkedOut}`,
    "--set",
    "environment=nonprod",
    "--set",
    "serviceRecords=true",
    "--set-json",
    `templateImages=${lockEntries}`,
  ];
  if (sharedVersion !== undefined) {
    args.push("--set-string", `sharedVersion=${sharedVersion}`);
  }
  args.push(...extra);
  const { stdout } = await run("helm", args);
  return stdout;
}

function documentOf(stdout: string, kind: string, name: string): string {
  const found = stdout
    .split(/^---$/m)
    .find(
      (document) =>
        new RegExp(`^kind: ${kind}$`, "m").test(document) &&
        new RegExp(`^  name: ${name}$`, "m").test(document),
    );
  assert.ok(found, `no ${kind} named ${name} in the render`);
  return found;
}

function syncRevisions(stdout: string): string[] {
  const set = documentOf(stdout, "ApplicationSet", "golden-path-services");
  const records = documentOf(stdout, "Application", "service-records");
  return [
    ...set.matchAll(/^ {8}revision: "([^"]+)"$/gm),
    ...set.matchAll(/^ {8}targetRevision: "([^"]+)"$/gm),
    ...records.matchAll(/^ {4}targetRevision: "([^"]+)"$/gm),
  ].map((match) => match[1] ?? "");
}

test("a named sharedVersion renders the registrations, the workload chart and the service records at that commit", async () => {
  const revisions = syncRevisions(await delivery(shared));
  assert.deepEqual(revisions, [shared, shared, shared]);
});

test("without a sharedVersion, every shared source keeps the checked-out revision, so the render is unchanged", async () => {
  const revisions = syncRevisions(await delivery());
  assert.deepEqual(revisions, [checkedOut, checkedOut, checkedOut]);
});

test("with suborgTenancy, the generator and the service records read the environment's own folder at revision, so a named sharedVersion leaves them at the checked-out commit", async () => {
  const stdout = await delivery(shared, ["--set", "suborgTenancy=true"]);
  const set = documentOf(stdout, "ApplicationSet", "golden-path-services");
  const records = documentOf(stdout, "Application", "service-records");
  assert.match(set, new RegExp(`^ {8}revision: "${checkedOut}"$`, "m"));
  assert.match(records, new RegExp(`^ {4}targetRevision: "${checkedOut}"$`, "m"));
});

test("a sharedVersion that is not a full commit is refused by the chart schema, naming the key", async () => {
  await assert.rejects(delivery("main"), (error: unknown) => {
    assert.match(String((error as { stderr?: string }).stderr), /sharedVersion/);
    return true;
  });
});
