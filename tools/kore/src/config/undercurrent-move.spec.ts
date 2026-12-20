import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "./index.js";

const folder = "apps/undercurrent";
const pinnedCommit = "3125d1e0cb7003aa7054247730b14d96412db766";
const tokenShape = new RegExp(["gh[pousr]", "_[A-Za-z0-9]{8,}"].join(""));
const patShape = new RegExp(["github", "_pat_[A-Za-z0-9_]{8,}"].join(""));
const excludedTests = [
  "app-check-workflow",
  "images-workflow",
  "package-seed",
  "package-visibility",
  "repository-files",
  "ruleset",
  "workflows",
];

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(join(await findRoot(), path));
    return true;
  } catch {
    return false;
  }
}

async function files(path: string): Promise<string[]> {
  return readdir(join(await findRoot(), path), { recursive: true });
}

test("names the new folder apps/undercurrent with its BFF, frontend, migrations and check script", async () => {
  for (const path of [
    `${folder}/bff/build.gradle.kts`,
    `${folder}/frontend/package.json`,
    `${folder}/frontend/package-lock.json`,
    `${folder}/migrations/V1__create_session_tables.sql`,
    `${folder}/scripts/check.sh`,
  ]) {
    assert.equal(await exists(path), true, `${path} must exist after the move`);
  }
});

test("pins the source commit of corekraft/undercurrent in the byte check script as one full commit id", async () => {
  const check = await read("tools/undercurrent-byte-check/check.mjs");
  assert.match(check, new RegExp(`\\b${pinnedCommit}\\b`));
});

test("leaves the .github folder of the old repository out of the folder", async () => {
  assert.equal(await exists(`${folder}/.github`), false);
});

test("leaves out the seven tests that read the old .github folder", async () => {
  for (const name of excludedTests) {
    assert.equal(
      await exists(`${folder}/tests/${name}.test.mjs`),
      false,
      `tests/${name}.test.mjs reads the old .github folder and must stay out`,
    );
  }
});

const workflowsThatMayNameTheFolder = [
  "check.yml",
  "app-images.yml",
  "images.yml",
];

test("publishes no image from the folder: no workflow of the root names apps/undercurrent, except the workflows that carry its checks and images", async () => {
  const workflows = await files(".github/workflows");
  for (const name of workflows) {
    if (workflowsThatMayNameTheFolder.includes(name)) {
      continue;
    }
    const text = await read(join(".github/workflows", name));
    assert.equal(
      text.includes(folder),
      false,
      `${name} must not name ${folder}`,
    );
  }
});

test("reads the undercurrent-images flag in images.yml when that workflow exists, and passes while it does not", async () => {
  if (!(await exists(".github/workflows/images.yml"))) {
    return;
  }
  const text = await read(".github/workflows/images.yml");
  assert.match(
    text,
    /undercurrent-images/,
    "images.yml must read the undercurrent-images flag",
  );
});

test("runs the Undercurrent checks in the check workflow behind a path filter for apps/undercurrent", async () => {
  const check = await read(".github/workflows/check.yml");
  assert.match(check, /\^\(apps\/undercurrent\//);
  assert.match(check, /mise run test-undercurrent/);
});

test("defines the mise task that runs the Undercurrent checks in apps/undercurrent", async () => {
  const mise = await read(".mise.toml");
  assert.match(
    mise,
    /\[tasks\.test-undercurrent\]\ndescription = "[^"]+"\ndir = "apps\/undercurrent"\nrun = "scripts\/check\.sh"/,
  );
});

test("holds no token-shaped text in any text file of the folder", async () => {
  for (const name of await files(folder)) {
    if (
      !/\.(kt|kts|ts|tsx|mjs|js|json|md|sql|sh|yaml|yml|css|html)$/.test(name)
    ) {
      continue;
    }
    const text = await read(join(folder, name));
    assert.equal(
      tokenShape.test(text),
      false,
      `${name} holds token-shaped text`,
    );
    assert.equal(patShape.test(text), false, `${name} holds token-shaped text`);
  }
});
