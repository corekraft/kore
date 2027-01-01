import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "./index.js";

async function read(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

function taskBlock(mise: string, name: string): string {
  const match = mise.match(
    new RegExp(`\\[tasks\\.${name}\\]\\n((?:(?!\\[).*\\n?)*)`),
  );
  assert.ok(match, `.mise.toml defines the ${name} task`);
  return match[1] ?? "";
}

test("the scan job installs the CLI dependencies, then runs the scanner spec task", async () => {
  const workflow = await read(".github/workflows/check.yml");
  const start = workflow.indexOf("\n  scan:\n");
  assert.ok(start >= 0, "check.yml defines the scan job");
  const rest = workflow.slice(start + 1);
  const scanJob = rest.slice(
    0,
    rest.slice(1).search(/\n  [a-z][a-z-]*:\n/) + 1,
  );
  assert.match(
    scanJob,
    /run: npm ci --prefix tools\/kore\n[\s\S]*run: mise run test-integration-scanner-options\n/,
  );
});

test("the scanner spec task runs the npm script that sets its gate", async () => {
  const block = taskBlock(
    await read(".mise.toml"),
    "test-integration-scanner-options",
  );
  assert.match(
    block,
    /run = "npm --prefix tools\/kore run test:scanner-options"/,
  );
});

test("the npm script runs only the scanner spec, with its gate set", async () => {
  const pkg = JSON.parse(await read("tools/kore/package.json")) as {
    scripts: Record<string, string>;
  };
  assert.match(
    pkg.scripts["test:scanner-options"] ?? "",
    /^KORE_CHECK_SCANNER_OPTIONS=1 vitest run --config vitest\.integration\.config\.ts integration\/config\/secret-scanner-options\.spec\.ts$/,
  );
});
