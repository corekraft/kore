import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath = "infra/hosts/vps/test/render-agents-housekeeping-prune.yaml";
const hcFolder = "/home/agent/.local/bin";
const pathPrefix = "Environment=PATH=";

async function renderService(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "agents-housekeeping-prune-"));
  const serviceOut = join(dir, "kore-worktree-prune.service");
  try {
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      join(await findRoot(), playbookPath),
      "-e",
      `service_out=${serviceOut}`,
    ]);
    return await readFile(serviceOut, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function servicePath(): Promise<string[]> {
  const line = (await renderService())
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text.startsWith(pathPrefix));
  assert.ok(line, "the rendered prune service must set Environment=PATH");
  return line.slice(pathPrefix.length).split(":");
}

test("the prune service PATH includes the folder that holds hc, so the timer finds hc", async () => {
  assert.ok(
    (await servicePath()).includes(hcFolder),
    `the prune service PATH must include ${hcFolder}, where the agents role links hc`,
  );
});

test("the prune service PATH keeps the mise shims and the system folders, so the node command still resolves", async () => {
  const path = await servicePath();
  for (const folder of [
    "/home/agent/.local/share/mise/shims",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ]) {
    assert.ok(path.includes(folder), `the prune service PATH must keep ${folder}`);
  }
});
