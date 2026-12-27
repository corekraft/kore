import assert from "node:assert/strict";
import { test } from "vitest";
import {
  HANDLERS_FILE,
  MAIN_TASKS_FILE,
  MODULES_FILE,
  DROPIN_DEST,
  RESTART_HANDLER,
  ROLE,
  commandOf,
  conditionsOf,
  findTask,
  indexOfTask,
  readDefaults,
  readList,
  readText,
  roleFiles,
  turnedOffByDefaults,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  K3S_BINARY,
  K3S_EXISTS,
  KEPT_PATHS,
  REMOVE_CONDITIONS,
  REMOVE_FLAG,
  UNDO_TASKS_FILE,
  UNDO_TASKS_NAME,
  covers,
  isReadOnly,
  readInstallWrites,
  readRuntimeClass,
  resolveVariables,
} from "./vps-agent-runner-spike-kata-undo-support.js";

async function removedPaths(): Promise<string[]> {
  const defaults = await readDefaults();
  return (await readList(UNDO_TASKS_FILE))
    .filter((task) => task["ansible.builtin.file"]?.state === "absent")
    .map((task) => task["ansible.builtin.file"]?.path ?? "")
    .map((path) => resolveVariables(path, defaults));
}

test("the undo is one included file, and every task in it runs only when the removal flag is true and the install flag is false", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === UNDO_TASKS_NAME,
  );
  assert.ok(
    include,
    `${MAIN_TASKS_FILE} needs one task that runs ansible.builtin.include_tasks on ${UNDO_TASKS_NAME}`,
  );
  assert.deepEqual(conditionsOf(include), REMOVE_CONDITIONS);
  const tasks = await readList(UNDO_TASKS_FILE);
  assert.ok(tasks.length > 0, `${UNDO_TASKS_FILE} holds no task`);
  for (const task of tasks) {
    for (const condition of REMOVE_CONDITIONS) {
      assert.ok(
        conditionsOf(task).includes(condition),
        `task "${task.name}" needs the condition ${condition}, so a run without the removal never reaches it`,
      );
    }
  }
});

test("a run with every variable at its default runs no undo task", async () => {
  const defaults = await readDefaults();
  assert.equal(
    defaults[REMOVE_FLAG],
    false,
    `${REMOVE_FLAG} must default to false`,
  );
  const main = await readList(MAIN_TASKS_FILE);
  const tasks = [
    ...main.filter(
      (task) => task["ansible.builtin.include_tasks"] === UNDO_TASKS_NAME,
    ),
    ...(await readList(UNDO_TASKS_FILE)),
  ];
  for (const task of tasks) {
    assert.ok(
      conditionsOf(task).some((condition) =>
        turnedOffByDefaults(condition, defaults),
      ),
      `task "${task.name}" can run with the defaults; give it the condition ${REMOVE_FLAG} | bool`,
    );
  }
});

test("a run with both the install flag and the removal flag true fails with a message that names both flags", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const refusal = main.find((task) =>
    JSON.stringify(task["ansible.builtin.assert"] ?? {}).includes(REMOVE_FLAG),
  );
  assert.ok(
    refusal,
    `${MAIN_TASKS_FILE} needs one assert task on ${REMOVE_FLAG} and agent_runner_spike_kata`,
  );
  const that = JSON.stringify(refusal["ansible.builtin.assert"]?.that);
  assert.ok(that.includes("agent_runner_spike_kata | bool"));
  const message = refusal["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(
    message.includes(REMOVE_FLAG) &&
      message.includes("agent_runner_spike_kata"),
  );
  assert.ok(message.length > 60, "the message must say which flag to turn off");
  const defaults = await readDefaults();
  assert.ok(
    conditionsOf(refusal).some((condition) =>
      turnedOffByDefaults(condition, defaults),
    ),
    "the assert runs only when the removal flag is true, so the defaults run nothing",
  );
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === UNDO_TASKS_NAME,
  );
  assert.ok(include);
  assert.ok(indexOfTask(main, refusal) < indexOfTask(main, include));
  const install = main.find(
    (task) => task["ansible.builtin.include_tasks"] === "kata.yaml",
  );
  assert.ok(install);
  assert.ok(indexOfTask(main, refusal) < indexOfTask(main, install));
});

test("the undo reads the k3s binary first, and every kubectl task runs only when the binary exists", async () => {
  const tasks = await readList(UNDO_TASKS_FILE);
  const check = findTask(tasks, K3S_BINARY);
  assert.equal(check["ansible.builtin.stat"]?.path, K3S_BINARY);
  assert.equal(check.register, "spike_kata_k3s_binary");
  const kubectl = tasks.filter((task) =>
    commandOf(task).startsWith("k3s kubectl"),
  );
  assert.ok(
    kubectl.length >= 2,
    `${UNDO_TASKS_FILE} needs the pod check and the delete`,
  );
  for (const task of kubectl) {
    assert.ok(
      conditionsOf(task).includes(K3S_EXISTS),
      `task "${task.name}" needs the condition ${K3S_EXISTS}`,
    );
    assert.ok(indexOfTask(tasks, check) < indexOfTask(tasks, task));
  }
});

test("a pod that uses the RuntimeClass stops the undo before anything is removed", async () => {
  const tasks = await readList(UNDO_TASKS_FILE);
  const runtimeClass = await readRuntimeClass();
  const read = tasks.find((task) =>
    commandOf(task).startsWith("k3s kubectl get pods -A"),
  );
  assert.ok(
    read,
    `${UNDO_TASKS_FILE} needs one command task that runs k3s kubectl get pods -A`,
  );
  assert.ok(commandOf(read).includes("runtimeClassName"));
  assert.ok(commandOf(read).includes(runtimeClass.name));
  assert.ok(
    isReadOnly(read) && read.changed_when === false,
    `task "${read.name}" only reads; it needs check_mode: false and changed_when: false`,
  );
  const guard = tasks.find((task) =>
    JSON.stringify(task["ansible.builtin.assert"] ?? {}).includes(
      `${read.register}`,
    ),
  );
  assert.ok(
    guard,
    `${UNDO_TASKS_FILE} needs an assert on ${read.register} that fails when a pod uses the RuntimeClass`,
  );
  const message = guard["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(message.includes(runtimeClass.name) && message.length > 60);
  assert.ok(indexOfTask(tasks, read) < indexOfTask(tasks, guard));
  const first = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.state === "absent" ||
      commandOf(task).includes(" delete "),
  );
  assert.ok(first);
  assert.ok(indexOfTask(tasks, guard) < indexOfTask(tasks, first));
});

test("the RuntimeClass that the install applies is deleted by name, and a missing object is no error", async () => {
  const tasks = await readList(UNDO_TASKS_FILE);
  const { kind, name } = await readRuntimeClass();
  const expected = `k3s kubectl delete ${kind.toLowerCase()} ${name} --ignore-not-found`;
  const remove = tasks.find((task) => commandOf(task) === expected);
  assert.ok(
    remove,
    `${UNDO_TASKS_FILE} needs one command task that runs ${expected}`,
  );
});

test("the drop-in is removed and k3s restarts through the handler of the install, and no other service restarts", async () => {
  const tasks = await readList(UNDO_TASKS_FILE);
  const dropin = tasks.find(
    (task) => task["ansible.builtin.file"]?.path === DROPIN_DEST,
  );
  assert.equal(dropin?.["ansible.builtin.file"]?.state, "absent");
  assert.equal(dropin?.notify, RESTART_HANDLER);
  const handlers = await readList(HANDLERS_FILE);
  assert.ok(handlers.some((handler) => handler.name === RESTART_HANDLER));
  const services = [
    ...tasks,
    ...handlers,
    ...(await readList(MAIN_TASKS_FILE)),
  ].filter((task) => task["ansible.builtin.service"] !== undefined);
  assert.ok(services.length > 0);
  for (const task of services) {
    assert.equal(
      task["ansible.builtin.service"]?.name,
      "k3s",
      `task "${task.name}" may restart only k3s`,
    );
    assert.equal(task["ansible.builtin.service"]?.state, "restarted");
  }
});

test("the prefix with its marker, the cache folder with its tarball and the modules file are removed", async () => {
  const removed = await removedPaths();
  const defaults = await readDefaults();
  const marker = resolveVariables(
    "{{ agent_runner_spike_kata_prefix }}/.kore-version",
    defaults,
  );
  for (const path of [marker, MODULES_FILE]) {
    assert.ok(
      removed.some((item) => covers(item, path)),
      `${UNDO_TASKS_FILE} must remove ${path}`,
    );
  }
  const tarball = resolveVariables(
    "{{ agent_runner_spike_kata_cache_dir }}/kata-static-{{ agent_runner_spike_kata_version }}-amd64.tar.zst",
    defaults,
  );
  assert.ok(
    removed.some((item) => covers(item, tarball)),
    `${UNDO_TASKS_FILE} must remove ${tarball}`,
  );
  assert.ok(
    removed.includes(String(defaults["agent_runner_spike_kata_prefix"])),
  );
});

test("the removal list covers every path and object that the install writes", async () => {
  const writes = await readInstallWrites();
  assert.deepEqual(
    writes.unclassified,
    [],
    "the install runs a task that this spec cannot classify; add its undo to the role and teach readInstallWrites about it",
  );
  assert.ok(
    writes.paths.length >= 5,
    "the spec must read the paths of the install",
  );
  const removed = await removedPaths();
  for (const path of writes.paths) {
    if (KEPT_PATHS.includes(path)) {
      continue;
    }
    assert.ok(
      removed.some((item) => covers(item, path)),
      `the install writes ${path}, and ${UNDO_TASKS_FILE} has no task that removes it. Add an undo task with state: absent.`,
    );
  }
  const undo = (await readList(UNDO_TASKS_FILE)).map(commandOf);
  for (const { kind, name } of writes.objects) {
    assert.ok(
      undo.includes(
        `k3s kubectl delete ${kind.toLowerCase()} ${name} --ignore-not-found`,
      ),
      `the install applies ${kind} ${name}, and ${UNDO_TASKS_FILE} has no delete for it`,
    );
  }
});

test("the loaded modules, the package zstd and the drop-in folder of k3s stay", async () => {
  const removed = await removedPaths();
  for (const path of KEPT_PATHS) {
    assert.ok(!removed.some((item) => covers(item, path)), `${path} stays`);
  }
  const text = await readText(UNDO_TASKS_FILE);
  assert.ok(
    !/modprobe|rmmod|ansible\.builtin\.apt|zstd/.test(text),
    "the undo must not unload a module or remove zstd",
  );
  const files = await roleFiles();
  assert.ok(
    files.some((file) => file.endsWith(UNDO_TASKS_NAME)),
    `${ROLE} needs ${UNDO_TASKS_NAME}`,
  );
});
