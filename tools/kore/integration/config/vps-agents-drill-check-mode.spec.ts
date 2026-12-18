import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const DRILL_TAG = "  tags: [kore-drill-identity]";
const DRILL_DIRECTORY_DEST = /dest: "?\/usr\/local\/libexec\/kore-drill\//;
const AGE_COPY_NAME = "Copy the age tools into the root-owned directory";
const CHECK_MODE_GATE = "agents_drill_setup_enabled and not ansible_check_mode";
const NODE_DIRECTORY_PATH =
  /^    path: "?\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}"?$/m;

function topLevelTasks(text: string): string[] {
  return text
    .split(/^(?=- name: )/m)
    .filter((task) => task.startsWith("- name: "));
}

function nameOf(task: string): string {
  return task.split("\n", 1)[0] ?? "";
}

function whenOf(task: string): string | undefined {
  return task.match(/^  when: (.*)$/m)?.[1];
}

test("the age tools copy skips in check mode and keeps the drill-setup gate on a real run", async () => {
  const tasks = topLevelTasks(await readRoot(`${role}/tasks/main.yaml`));
  const copy = tasks.find(
    (task) => nameOf(task) === `- name: ${AGE_COPY_NAME}`,
  );

  assert.ok(copy, `the role has a task named "${AGE_COPY_NAME}"`);
  assert.equal(
    whenOf(copy),
    CHECK_MODE_GATE,
    "the copy runs only when drill-setup is on and the run is not a check-mode dry run",
  );
});

test("every copy into the drill directory in the kore-drill-identity tag skips in check mode", async () => {
  const tasks = topLevelTasks(await readRoot(`${role}/tasks/main.yaml`));
  const copies = tasks.filter(
    (task) =>
      task.includes(DRILL_TAG) &&
      task.includes("ansible.builtin.copy:") &&
      DRILL_DIRECTORY_DEST.test(task),
  );

  assert.ok(copies.length > 0, "the tag has copies into the drill directory");
  for (const task of copies) {
    assert.equal(whenOf(task), CHECK_MODE_GATE, nameOf(task));
  }
});

test("the root-owned node directory is set to mode 0755 on each run, not left at the copied mode", async () => {
  const tasks = topLevelTasks(await readRoot(`${role}/tasks/main.yaml`));
  const modeTask = tasks.find(
    (task) =>
      task.includes(DRILL_TAG) &&
      task.includes("ansible.builtin.file:") &&
      NODE_DIRECTORY_PATH.test(task),
  );

  assert.ok(modeTask, "the tag sets the mode of the root-owned node directory");
  assert.match(modeTask, /^    state: directory$/m);
  assert.match(modeTask, /^    owner: root$/m);
  assert.match(modeTask, /^    mode: "0755"$/m);
  assert.equal(whenOf(modeTask), CHECK_MODE_GATE, nameOf(modeTask));
});

test("drill-setup stays off in the nonprod and prod overlays", async () => {
  const { flags } = await loadRepository("vps");

  assert.equal(flagEntry(flags, "drill-setup")?.kind, "feature");
  for (const name of ["nonprod", "prod"]) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.["drill-setup"] ?? false, false, name);
  }
});
