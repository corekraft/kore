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

test("the download waits for its cache folder in a check-mode run, because get_url fails on a destination folder that the folder task did not create", async () => {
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

test("the version marker and the containerd drop-in carry no check-mode guard, so a check-mode run shows both as a change on a fresh host", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const marker = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest === MARKER,
  );
  const dropin = tasks.find(
    (task) => task["ansible.builtin.template"]?.dest === DROPIN_DEST,
  );
  assert.ok(marker, `${KATA_TASKS_FILE} needs the copy task of ${MARKER}`);
  assert.ok(
    dropin,
    `${KATA_TASKS_FILE} needs the template task of ${DROPIN_DEST}`,
  );
  for (const task of [marker, dropin]) {
    assert.equal(
      mentionsCheckMode(task),
      false,
      `task "${task.name}" must not name ${CHECK_MODE_NAME}: the pinned ansible-core reports it as changed when its folder is absent, so the diff shows it`,
    );
  }
  assert.equal(
    tasks.some((task) => task["ansible.builtin.stat"]?.path === PREFIX_VAR),
    false,
    `${KATA_TASKS_FILE} needs no stat of ${PREFIX_VAR}: nothing waits for that folder`,
  );
  assert.equal(
    createsFolder(tasks, DROPIN_DIR).register,
    undefined,
    "nothing reads the result of the drop-in folder task, so it needs no register key",
  );
});

test("a guard that names ansible_check_mode names the cache folder condition, so a real run never skips", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const allowed = folderGuard(createsFolder(tasks, CACHE_DIR));
  for (const task of tasks.filter(mentionsCheckMode)) {
    const afterUnpack = task["ansible.builtin.assert"] !== undefined;
    for (const condition of conditionsOf(task).filter((item) =>
      item.includes(CHECK_MODE_NAME),
    )) {
      assert.ok(
        condition === allowed ||
          (afterUnpack && condition === `not ${CHECK_MODE_NAME}`),
        `task "${task.name}" has the condition ${condition}; a condition on ${CHECK_MODE_NAME} must be ${allowed}`,
      );
    }
  }
});

test("the tasks that only read keep check_mode: false", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const readers = tasks.filter(
    (task) =>
      JSON.stringify(task).includes(`cat ${MARKER}`) ||
      JSON.stringify(task).includes("kubectl diff"),
  );
  assert.equal(readers.length, 2);
  for (const task of readers) {
    assert.equal(
      task.check_mode,
      false,
      `task "${task.name}" needs check_mode: false`,
    );
  }
});
