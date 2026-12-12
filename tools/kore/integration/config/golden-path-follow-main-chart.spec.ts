import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const sha = "c".repeat(40);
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

async function delivery(revision: string): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${revision}`,
    "--set",
    "environment=nonprod",
    "--set-json",
    `templateImages=${lockEntries}`,
  ]);
  return stdout;
}

async function failure(revision: string): Promise<string> {
  try {
    await delivery(revision);
  } catch (error) {
    return String((error as { stderr?: string }).stderr);
  }
  return assert.fail(`expected revision ${revision} to be refused`);
}

test("a revision of main renders an ApplicationSet that follows main in its generator and in its Applications", async () => {
  const set = await delivery("main");
  assert.match(set, /^ {8}revision: "main"$/m);
  assert.match(set, /targetRevision: "main"/);
  assert.doesNotMatch(set, new RegExp(sha));
});

test("a full commit sha still renders, pinned to that commit, so the flag-off sync is unchanged", async () => {
  const set = await delivery(sha);
  assert.match(set, new RegExp(`revision: "${sha}"`));
  assert.doesNotMatch(set, /revision: "main"/);
});

test("a branch other than main is refused, so the sync never follows a branch", async () => {
  const message = await failure("release");
  assert.match(message, /revision/);
});

test("a tag is refused, so the sync never follows a tag", async () => {
  const message = await failure("v1.0.0");
  assert.match(message, /revision/);
});

test("the word main must be exact, so Main is refused", async () => {
  const message = await failure("Main");
  assert.match(message, /revision/);
});
