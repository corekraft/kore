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
const APPLY_AFTER = "Apply the objects of the spike access";
const DELETE_NAME =
  "Delete the generic-device-plugin DaemonSet of the spike cluster";
const ACCESS_GUARD = "agent_runner_spike_access | bool";
const ACCESS_FLAG = "agent_runner_spike_access";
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
  return value as Task[];
}

async function readDefaults(): Promise<Record<string, unknown>> {
  const root = await findRoot();
  const value: unknown = parse(
    await readFile(join(root, DEFAULTS_FILE), "utf8"),
  );
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${DEFAULTS_FILE} must hold a YAML mapping of role variables`,
  );
  return value as Record<string, unknown>;
}

function whenOf(task: Task): string | undefined {
  return typeof task.when === "string" ? task.when : task.when?.[0];
}

function indexOfTask(tasks: readonly Task[], name: string): number {
  const index = tasks.findIndex((task) => task.name === name);
  assert.ok(index >= 0, `${TASKS_FILE} needs the task "${name}"`);
  return index;
}

test("the delete task comes right after the apply of the spike access, with the same condition", async () => {
  const tasks = await readTasks();
  const apply = tasks[indexOfTask(tasks, APPLY_AFTER)];
  const deleteIndex = indexOfTask(tasks, DELETE_NAME);
  assert.equal(
    deleteIndex,
    indexOfTask(tasks, APPLY_AFTER) + 1,
    `"${DELETE_NAME}" needs to follow "${APPLY_AFTER}" at once`,
  );
  assert.equal(whenOf(apply ?? {}), ACCESS_GUARD);
  assert.equal(whenOf(tasks[deleteIndex] ?? {}), ACCESS_GUARD);
});

test("the delete task runs one kubectl command in kube-system, with --ignore-not-found so a repeat is safe", async () => {
  const tasks = await readTasks();
  const task = tasks[indexOfTask(tasks, DELETE_NAME)];
  assert.equal(task?.["ansible.builtin.command"]?.cmd, DELETE_CMD);
});

test("the delete task runs only when the access flag is on, and no other condition", async () => {
  const tasks = await readTasks();
  const task = tasks[indexOfTask(tasks, DELETE_NAME)];
  assert.equal(task?.when, ACCESS_GUARD);
});

test("no file of the role names generic-device-plugin except the delete task", async () => {
  const files = await readRoleFiles();
  const named = [...files.entries()]
    .filter(([, text]) => text.includes(PLUGIN_NAME))
    .map(([path]) => path);
  assert.deepEqual(
    named,
    [TASKS_FILE],
    `only ${TASKS_FILE} may name ${PLUGIN_NAME}, in the delete task`,
  );
  const tasks = await readTasks();
  const namedTasks = tasks.filter((task) =>
    JSON.stringify(task).includes(PLUGIN_NAME),
  );
  assert.deepEqual(
    namedTasks.map((task) => task.name),
    [DELETE_NAME],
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

test("a run with every variable at its default runs no delete, because the access flag defaults to false", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[ACCESS_FLAG], false);
});
