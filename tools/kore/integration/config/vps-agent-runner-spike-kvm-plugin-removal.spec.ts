import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const TASKS_FILE = `${ROLE}/tasks/main.yaml`;
const DEFAULTS_FILE = `${ROLE}/defaults/main.yaml`;
const TEMPLATE_FILE = `${ROLE}/templates/kvm-device-plugin.yaml.j2`;
const TEMPLATE_NAME = "kvm-device-plugin";
const APPLY_AFTER = "Apply the objects of the spike access";
const CHECK_K3S =
  "Check that the k3s binary exists before the objects of the spike access are removed";
const REMOVE_OBJECTS =
  "Remove the objects of the spike access when the access is off and k3s exists";
const ACCESS_DELETE =
  "Delete the generic-device-plugin DaemonSet of the spike cluster";
const REMOVAL_DELETE =
  "Delete the generic-device-plugin DaemonSet when the access is off and k3s exists";
const ACCESS_GUARD = "agent_runner_spike_access | bool";
const ACCESS_FLAG = "agent_runner_spike_access";
const REMOVAL_GUARD =
  "agent_runner_spike_access_remove | bool and not (agent_runner_spike_access | bool) and spike_k3s_binary.stat.exists";
const DELETE_CMD =
  "k3s kubectl -n kube-system delete daemonset generic-device-plugin --ignore-not-found";
const PLUGIN_NAME = "generic-device-plugin";
const PLUGIN_RESOURCE = "devic.es/kvm";
const IMAGE_VARIABLE = "agent_runner_spike_kvm_plugin_image";

interface Task {
  readonly name?: string;
  readonly when?: string | readonly string[];
  readonly "ansible.builtin.command"?: {
    readonly cmd?: string;
    readonly stdin?: string;
  };
}

async function readRoleFiles(): Promise<Map<string, string>> {
  const root = await findRoot();
  const roleDir = join(root, ROLE);
  const entries = await readdir(roleDir, {
    recursive: true,
    withFileTypes: true,
  });
  const files = new Map<string, string>();
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const path = join(entry.parentPath, entry.name);
    const relative = path.slice(root.length + 1);
    files.set(relative, await readFile(path, "utf8"));
  }
  return files;
}

async function readTasks(): Promise<Task[]> {
  const files = await readRoleFiles();
  const text = files.get(TASKS_FILE);
  assert.ok(text !== undefined, `${TASKS_FILE} needs to exist`);
  const value: unknown = parse(text);
  assert.ok(
    Array.isArray(value),
    `${TASKS_FILE} must hold a YAML list, with one item per line that starts with a dash`,
  );
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function readDefaults(): Promise<Record<string, unknown>> {
  const root = await findRoot();
  const value: unknown = parse(
    await readFile(join(root, DEFAULTS_FILE), "utf8"),
  );
  assert.ok(
    isRecord(value),
    `${DEFAULTS_FILE} must hold a YAML mapping of role variables`,
  );
  return value;
}

function whenOf(
  task: Task | undefined,
): string | readonly string[] | undefined {
  return task?.when;
}

function indexOfTask(tasks: readonly Task[], name: string): number {
  const index = tasks.findIndex((task) => task.name === name);
  assert.ok(index >= 0, `${TASKS_FILE} needs the task "${name}"`);
  return index;
}

test("the access delete comes right after the apply of the spike access, with the same condition", async () => {
  const tasks = await readTasks();
  const applyIndex = indexOfTask(tasks, APPLY_AFTER);
  const deleteIndex = indexOfTask(tasks, ACCESS_DELETE);
  assert.equal(
    deleteIndex,
    applyIndex + 1,
    `"${ACCESS_DELETE}" needs to follow "${APPLY_AFTER}" at once`,
  );
  assert.equal(whenOf(tasks[applyIndex]), ACCESS_GUARD);
  assert.equal(whenOf(tasks[deleteIndex]), ACCESS_GUARD);
});

test("the removal delete comes right after the k3s binary check, under the same condition as the removal of the objects", async () => {
  const tasks = await readTasks();
  const checkIndex = indexOfTask(tasks, CHECK_K3S);
  const deleteIndex = indexOfTask(tasks, REMOVAL_DELETE);
  assert.equal(
    deleteIndex,
    checkIndex + 1,
    `"${REMOVAL_DELETE}" needs to follow "${CHECK_K3S}" at once`,
  );
  const removeIndex = indexOfTask(tasks, REMOVE_OBJECTS);
  assert.equal(whenOf(tasks[removeIndex]), REMOVAL_GUARD);
  assert.equal(whenOf(tasks[deleteIndex]), REMOVAL_GUARD);
});

test("both delete tasks run the same kubectl command in kube-system, with --ignore-not-found so a repeat is safe", async () => {
  const tasks = await readTasks();
  for (const name of [ACCESS_DELETE, REMOVAL_DELETE]) {
    const task = tasks[indexOfTask(tasks, name)];
    assert.equal(task?.["ansible.builtin.command"]?.cmd, DELETE_CMD, name);
  }
});

test("the access delete runs only when the access flag is on, and the removal delete runs only under the removal condition", async () => {
  const tasks = await readTasks();
  assert.equal(whenOf(tasks[indexOfTask(tasks, ACCESS_DELETE)]), ACCESS_GUARD);
  assert.equal(
    whenOf(tasks[indexOfTask(tasks, REMOVAL_DELETE)]),
    REMOVAL_GUARD,
  );
});

test("no file of the role names generic-device-plugin except the two delete tasks", async () => {
  const files = await readRoleFiles();
  const named = [...files.entries()]
    .filter(([, text]) => text.includes(PLUGIN_NAME))
    .map(([path]) => path);
  assert.deepEqual(
    named,
    [TASKS_FILE],
    `only ${TASKS_FILE} may name ${PLUGIN_NAME}, in the two delete tasks`,
  );
  const tasks = await readTasks();
  const namedTasks = tasks.filter((task) =>
    JSON.stringify(task).includes(PLUGIN_NAME),
  );
  assert.deepEqual(
    namedTasks.map((task) => task.name),
    [ACCESS_DELETE, REMOVAL_DELETE],
  );
});

test("no task of the role names the device plugin template, which is deleted", async () => {
  const tasks = await readTasks();
  const naming = tasks.filter((task) =>
    JSON.stringify(task).includes(TEMPLATE_NAME),
  );
  assert.deepEqual(
    naming.map((task) => task.name),
    [],
    `no task of ${TASKS_FILE} may name ${TEMPLATE_NAME}`,
  );
});

test("no file of the role names the resource devic.es/kvm", async () => {
  const files = await readRoleFiles();
  const named = [...files.entries()]
    .filter(([, text]) => text.includes(PLUGIN_RESOURCE))
    .map(([path]) => path);
  assert.deepEqual(named, [], `no file of ${ROLE} may name ${PLUGIN_RESOURCE}`);
});

test("the role has no template of the device plugin, and its defaults hold no image of it", async () => {
  const root = await findRoot();
  assert.equal(
    existsSync(join(root, TEMPLATE_FILE)),
    false,
    `${TEMPLATE_FILE} must be deleted; the DaemonSet is removed, not applied`,
  );
  const defaults = await readDefaults();
  assert.equal(
    Object.hasOwn(defaults, IMAGE_VARIABLE),
    false,
    `${DEFAULTS_FILE} must not hold ${IMAGE_VARIABLE}`,
  );
});

test("a run with every variable at its default runs no delete, because both flags default to false", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[ACCESS_FLAG], false);
  assert.equal(defaults.agent_runner_spike_access_remove, false);
});
