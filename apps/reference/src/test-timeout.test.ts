import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const appRoot = fileURLToPath(new URL("..", import.meta.url));

function runnerEnvironmentOutsideTestFile(): NodeJS.ProcessEnv {
  const { NODE_TEST_CONTEXT: _inherited, ...environment } = process.env;
  return environment;
}

test("the test script gives each test a limit of 60 seconds", async () => {
  const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { scripts: { test: string } };
  assert.match(manifest.scripts.test, /--test-timeout=60000/);
});

test("a test that never ends fails by its name when the limit passes", () => {
  const run = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--test", "--test-timeout=1000", "src/testing/fixtures/test-never-ends.ts"],
    { cwd: appRoot, encoding: "utf8", timeout: 30_000, env: runnerEnvironmentOutsideTestFile() },
  );
  assert.equal(run.status, 1, `the run should fail, got status ${run.status}: ${run.stderr}`);
  assert.match(run.stdout, /a test that never ends/);
  assert.match(run.stdout, /test timed out after 1000ms/);
});
