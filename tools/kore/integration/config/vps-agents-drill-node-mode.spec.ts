import assert from "node:assert/strict";
import { test } from "vitest";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const COPY_TASK = /Copy the pinned node install/i;
const MODE_TASK = /Set the node directory to mode 0755/i;

function taskBlocks(tasks: string, pattern: RegExp): string[] {
  return tasks
    .split(/^- name: /m)
    .filter((block) => pattern.test(block.split("\n")[0] ?? ""));
}

function taskIndex(tasks: string, pattern: RegExp): number {
  return tasks
    .split(/^- name: /m)
    .findIndex((block) => pattern.test(block.split("\n")[0] ?? ""));
}

test("the role sets the node directory to mode 0755 in a task that runs after the copy", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const copy = taskIndex(tasks, COPY_TASK);
  const mode = taskIndex(tasks, MODE_TASK);

  assert.ok(copy >= 0, "the role copies the pinned node install");
  assert.ok(mode >= 0, "the role has a task that sets the node directory's mode");
  assert.ok(mode > copy, "the mode task runs after the copy task");

  const block = taskBlocks(tasks, MODE_TASK)[0] ?? "";
  assert.match(block, /ansible\.builtin\.file:/);
  assert.match(
    block,
    /path: "\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}"/,
  );
  assert.match(block, /^ {4}mode: "u=rwX,go=rX"$/m);
});

test("the mode task recurses over the node directory, so no file under it stays group-writable or world-writable", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = taskBlocks(tasks, MODE_TASK)[0] ?? "";

  assert.match(block, /^ {4}recurse: true$/m);
  assert.match(block, /^ {4}owner: root$/m);
  assert.match(block, /^ {4}group: root$/m);
  assert.match(block, /^ {4}mode: "u=rwX,go=rX"$/m);
});

test("the mode task runs under the drill setup gate and the kore-drill-identity tag", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = taskBlocks(tasks, MODE_TASK)[0] ?? "";

  assert.match(block, /^ {2}tags: \[kore-drill-identity\]$/m);
  assert.match(block, /^ {2}when: agents_drill_setup_enabled$/m);
});
