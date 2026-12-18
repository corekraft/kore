import assert from "node:assert/strict";
import { test } from "vitest";
import { readRoot, role } from "./vps-agents-delivery-support.js";

function taskBlocks(tasks: string, pattern: RegExp): string[] {
  return tasks
    .split(/^- name: /m)
    .filter((block) => pattern.test(block.split("\n")[0] ?? ""));
}

test("the agent account builds the kore tools in its own checkout, without running install scripts", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const build = taskBlocks(tasks, /Build the kore tools in the agent/i)[0];

  assert.ok(build, "the role builds the kore tools as the agent account");
  assert.match(build, /runuser/);
  assert.match(
    build,
    /npm --prefix tools\/kore ci --ignore-scripts && npm --prefix tools\/kore run build/,
  );
  assert.match(
    build,
    /^ {2}when: agents_weekly_drill_enabled and agents_local_environment\.features\['database-backups'\] \| default\(false\)$/m,
  );
});

test("the production dependencies are installed root-owned from the pinned node, without install scripts or dev packages", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const deps = taskBlocks(tasks, /production dependencies root-owned/i)[0];

  assert.ok(deps, "the role installs production dependencies root-owned");
  assert.match(
    deps,
    /"\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}\/bin\/npm"/,
  );
  assert.match(deps, /- --omit=dev/);
  assert.match(deps, /- --ignore-scripts/);
  assert.match(deps, /- \/usr\/local\/libexec\/kore-drill\/tools\/kore/);
  assert.match(
    deps,
    /^ {2}when: agents_weekly_drill_enabled and agents_local_environment\.features\['database-backups'\] \| default\(false\) and not ansible_check_mode$/m,
  );
});

test("the built dist and the package files are copied root-owned into the drill directory, replacing an earlier dist", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const clear = taskBlocks(tasks, /Remove the staged dist/i)[0];
  const dist = taskBlocks(tasks, /Copy the built kore tools/i)[0];
  const files = taskBlocks(tasks, /package files root-owned/i)[0];

  assert.ok(clear, "the role removes the staged dist before the copy");
  assert.match(clear, /state: absent/);
  assert.ok(dist, "the role copies dist root-owned");
  assert.match(
    dist,
    /dest: \/usr\/local\/libexec\/kore-drill\/tools\/kore\/dist\//,
  );
  assert.match(dist, /owner: root/);
  assert.match(dist, /mode: "0644"/);
  assert.match(dist, /directory_mode: "0755"/);
  assert.ok(files, "the role copies the package files root-owned");
  assert.match(files, /- package\.json/);
  assert.match(files, /- package-lock\.json/);
  assert.match(files, /owner: root/);
});

test("every staged build step is gated on the weekly drill flag", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const blocks = taskBlocks(
    tasks,
    /staged kore tools|Build the kore tools|package files root-owned|production dependencies root-owned|Copy the built kore tools/i,
  );

  assert.ok(blocks.length >= 5, "the five staged build tasks exist");
  for (const block of blocks) {
    assert.match(
      block,
      /^ {2}when: agents_weekly_drill_enabled and agents_local_environment\.features\['database-backups'\] \| default\(false\)( and not ansible_check_mode)?$/m,
    );
  }
});
