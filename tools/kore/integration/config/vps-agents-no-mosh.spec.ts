import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

// Docs: docs/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, name);
  // Drop the blank line and comment that introduce the next task.
  return block.replace(/(?:\n#[^\n]*|\n)+$/, "\n");
}

const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";

test("the agent runtime packages no longer include mosh but keep tmux", async () => {
  const tasks = await readRoot(tasksPath);
  const packages = taskBlock(tasks, "Install the agent runtime packages");
  assert.doesNotMatch(packages, /^ +- mosh$/m);
  assert.match(packages, /^ +- tmux$/m);
});

test("a host that still has mosh converges by losing the package and its config", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Remove the mosh package"),
    [
      "  ansible.builtin.apt:",
      "    name: mosh",
      "    state: absent",
      "    purge: true",
      "",
    ].join("\n"),
  );
});
