import assert from "node:assert/strict";
import { test } from "vitest";
import {
  KATA_TASKS_FILE,
  MARKER,
  DROPIN_DEST,
  CACHE_DIR,
  DROPIN_DIR,
  CHECK_MODE_NAME,
  readList,
  conditionsOf,
  createsFolder,
  folderGuard,
  mentionsCheckMode,
  indexOfTask,
} from "./vps-agent-runner-spike-kata-support.js";

const PREFIX_VAR = "{{ agent_runner_spike_kata_prefix }}";

test("the download waits for its cache folder in a check-mode run, because the folder task creates nothing there", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const folder = createsFolder(tasks, CACHE_DIR);
  const download = tasks.find(
    (task) => task["ansible.builtin.get_url"] !== undefined,
  );
  assert.ok(download, `${KATA_TASKS_FILE} needs one get_url task`);
  assert.ok(
    conditionsOf(download).includes(folderGuard(folder)),
    `task "${download.name}" needs the condition ${folderGuard(folder)}, so a check-mode run on a fresh host skips it while the folder is absent`,
  );
  assert.ok(indexOfTask(tasks, folder) < indexOfTask(tasks, download));
});

test("the containerd drop-in waits for its folder in a check-mode run", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const folder = createsFolder(tasks, DROPIN_DIR);
  const dropin = tasks.find(
    (task) => task["ansible.builtin.template"]?.dest === DROPIN_DEST,
  );
  assert.ok(
    dropin,
    `${KATA_TASKS_FILE} needs the template task of ${DROPIN_DEST}`,
  );
  assert.ok(
    conditionsOf(dropin).includes(folderGuard(folder)),
    `task "${dropin.name}" needs the condition ${folderGuard(folder)}, so a check-mode run on a fresh host skips it while the folder is absent`,
  );
  assert.ok(indexOfTask(tasks, folder) < indexOfTask(tasks, dropin));
});

test("the version marker waits for the Kata folder in a check-mode run, and a read-only stat tells whether the folder exists", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const stat = tasks.find(
    (task) => task["ansible.builtin.stat"]?.path === PREFIX_VAR,
  );
  assert.ok(
    stat,
    `${KATA_TASKS_FILE} needs one stat task on ${PREFIX_VAR}, because the unpack that creates the folder skips in check mode`,
  );
  assert.equal(
    stat.check_mode,
    false,
    `task "${stat.name}" only reads; it needs check_mode: false so a check-mode run still reads the folder`,
  );
  assert.ok(
    stat.register !== undefined,
    `task "${stat.name}" needs a register key`,
  );
  const marker = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest === MARKER,
  );
  assert.ok(marker, `${KATA_TASKS_FILE} needs the copy task of ${MARKER}`);
  const guard = `not ${CHECK_MODE_NAME} or ${stat.register}.stat.exists`;
  assert.ok(
    conditionsOf(marker).includes(guard),
    `task "${marker.name}" needs the condition ${guard}, so a check-mode run skips it while the folder is absent and a real run always writes`,
  );
  assert.ok(indexOfTask(tasks, stat) < indexOfTask(tasks, marker));
});

test("a guard that names ansible_check_mode always names the folder condition, so a real run never skips", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const allowed = new Set<string>();
  for (const path of [CACHE_DIR, DROPIN_DIR]) {
    const folder = tasks.find(
      (task) => task["ansible.builtin.file"]?.path === path,
    );
    if (folder?.register !== undefined) {
      allowed.add(folderGuard(folder));
    }
  }
  const stat = tasks.find(
    (task) => task["ansible.builtin.stat"]?.path === PREFIX_VAR,
  );
  if (stat?.register !== undefined) {
    allowed.add(`not ${CHECK_MODE_NAME} or ${stat.register}.stat.exists`);
  }
  for (const task of tasks.filter(mentionsCheckMode)) {
    const afterUnpack = task["ansible.builtin.assert"] !== undefined;
    for (const condition of conditionsOf(task).filter((item) =>
      item.includes(CHECK_MODE_NAME),
    )) {
      assert.ok(
        allowed.has(condition) ||
          (afterUnpack && condition === `not ${CHECK_MODE_NAME}`),
        `task "${task.name}" has the condition ${condition}; a condition on ${CHECK_MODE_NAME} must also name the folder that the task writes into: ${[...allowed].join(" or ")}`,
      );
    }
  }
});

test("the tasks that only read keep check_mode: false", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const readers = tasks.filter(
    (task) =>
      task["ansible.builtin.stat"]?.path === PREFIX_VAR ||
      JSON.stringify(task).includes(`cat ${MARKER}`) ||
      JSON.stringify(task).includes("kubectl diff"),
  );
  assert.equal(readers.length, 3);
  for (const task of readers) {
    assert.equal(
      task.check_mode,
      false,
      `task "${task.name}" needs check_mode: false`,
    );
  }
});
