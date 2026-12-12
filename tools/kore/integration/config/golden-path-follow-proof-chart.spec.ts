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

async function delivery(
  revision: string,
  environment = "nonprod",
): Promise<string> {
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
    `environment=${environment}`,
    "--set-json",
    `templateImages=${lockEntries}`,
  ]);
  return stdout;
}

async function failure(
  revision: string,
  environment = "nonprod",
): Promise<string> {
  try {
    await delivery(revision, environment);
  } catch (error) {
    return String((error as { stderr?: string }).stderr);
  }
  return assert.fail(
    `expected revision ${revision} on ${environment} to be refused`,
  );
}

test("a revision of proof/<flag> on nonprod renders an ApplicationSet that follows that proof branch in its generator and in its Applications", async () => {
  const set = await delivery("proof/golden-path-databases");
  assert.match(set, /^ {8}revision: "proof\/golden-path-databases"$/m);
  assert.match(set, /targetRevision: "proof\/golden-path-databases"/);
  assert.doesNotMatch(set, new RegExp(sha));
});

test("a proof branch on prod is refused, so prod never follows a proof branch", async () => {
  const message = await failure("proof/golden-path-databases", "prod");
  assert.match(message, /revision/);
});

test("a proof name with uppercase letters is refused, so the proof branch name matches the pattern exactly", async () => {
  const message = await failure("proof/Golden-Path");
  assert.match(message, /revision/);
});

test("a proof name with an underscore is refused, so the proof branch name matches the pattern exactly", async () => {
  const message = await failure("proof/golden_path");
  assert.match(message, /revision/);
});

test("a proof name with no flag after the slash is refused", async () => {
  const message = await failure("proof/");
  assert.match(message, /revision/);
});

test("a branch other than main or proof/<flag> is refused, so the sync never follows any other branch", async () => {
  const message = await failure("release");
  assert.match(message, /revision/);
});

test("a tag is refused, so the sync never follows a tag", async () => {
  const message = await failure("v1.0.0");
  assert.match(message, /revision/);
});
