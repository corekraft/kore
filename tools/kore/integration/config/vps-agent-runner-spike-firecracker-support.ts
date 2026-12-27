import assert from "node:assert/strict";
import { parse } from "yaml";
import {
  HANDLERS_FILE,
  MAIN_TASKS_FILE,
  RESTART_HANDLER,
  ROLE,
  assertInOrder,
  assertOnlyReadsBefore,
  commandOf,
  conditionsOf,
  failsWith,
  isReader,
  moduleOf,
  readDefaults,
  readText,
  taskMentioning,
  type DevTask,
} from "./vps-agent-runner-spike-devmapper-support.js";

export {
  HANDLERS_FILE,
  MAIN_TASKS_FILE,
  RESTART_HANDLER,
  ROLE,
  assertInOrder,
  assertOnlyReadsBefore,
  commandOf,
  conditionsOf,
  failsWith,
  moduleOf,
  readDefaults,
  readText,
  taskMentioning,
};
export type { DevTask };

export const INSTALL_FILE = `${ROLE}/tasks/firecracker.yaml`;
export const UNDO_FILE = `${ROLE}/tasks/firecracker-undo.yaml`;
export const DROPIN_TEMPLATE = `${ROLE}/templates/firecracker-dropin.toml.j2`;
export const CLASS_TEMPLATE_NAME = "runtime-runtimeclass.yaml.j2";
export const CLASS_TEMPLATE = `${ROLE}/templates/${CLASS_TEMPLATE_NAME}`;
export const FLAG = "agent_runner_spike_firecracker";
export const REMOVE_FLAG = `${FLAG}_remove`;
export const INSTALL_GUARD = `${FLAG} | bool`;
export const REMOVE_GUARDS = [`${REMOVE_FLAG} | bool`, `not (${FLAG} | bool)`];
export const HANDLER = "kata-firecracker";
export const VERSION = "v1.19.0";
export const SHA256 =
  "400ed33374acad0ab938d0462bfcc4b86a972ea0ae36c8caaab2cf9dc9df5d4a";
export const URL = `https://github.com/firecracker-microvm/firecracker/releases/download/${VERSION}/firecracker-${VERSION}-x86_64.tgz`;
export const PREFIX = "/opt/firecracker";
export const BIN_DIR = `${PREFIX}/${VERSION}/bin`;
export const CACHE_DIR = "/var/cache/kore/firecracker";
export const ARCHIVE_DIR = `release-${VERSION}-x86_64`;
export const MEMBERS = [
  `${ARCHIVE_DIR}/firecracker-${VERSION}-x86_64`,
  `${ARCHIVE_DIR}/jailer-${VERSION}-x86_64`,
];
export const KATA_PREFIX = "/opt/kata";
export const DROPIN =
  "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d/15-kata-firecracker.toml";
export const CONFIG_COPY = `${KATA_PREFIX}/share/kore/runtime-rs/configuration-rs-fc.toml`;

export type Defaults = Readonly<Record<string, string | number>>;

export async function readSteps(file: string): Promise<DevTask[]> {
  const tasks: unknown = parse(await readText(file));
  assert.ok(
    Array.isArray(tasks) &&
      tasks.length > 0 &&
      tasks.every(
        (item) =>
          item !== null && typeof item === "object" && !Array.isArray(item),
      ),
    `${file} must hold a YAML list with at least one task. Add the tasks of the Firecracker step to it.`,
  );
  return tasks;
}

export async function flatDefaults(): Promise<Defaults> {
  const flat: Record<string, string | number> = {};
  for (const [name, value] of Object.entries(await readDefaults())) {
    if (typeof value === "string" || typeof value === "number") {
      flat[name] = value;
    }
  }
  return flat;
}

export function render(text: string, defaults: Defaults): string {
  let rendered = text;
  for (let pass = 0; pass < 6; pass += 1) {
    rendered = rendered.replace(/\{\{ (\w+) \}\}/g, (_match, name: string) => {
      const value = defaults[name];
      assert.ok(
        value !== undefined,
        `a text uses {{ ${name} }}, and the defaults file must give ${name} as a string or a number`,
      );
      return String(value);
    });
  }
  assert.ok(
    !rendered.includes("{{") && !rendered.includes("{%"),
    "a text may use only the plain variables of the defaults file, in the form {{ name }}",
  );
  return rendered;
}

export function valueOf(task: DevTask, key: string): unknown {
  return Object.entries(task).find(([name]) => name === key)?.[1];
}

export function argsOf(task: DevTask): Readonly<Record<string, unknown>> {
  const value = valueOf(task, moduleOf(task));
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

export function argOf(task: DevTask, key: string): string {
  const value = argsOf(task)[key];
  assert.equal(
    typeof value,
    "string",
    `task "${task.name}" needs the argument ${key} as a string`,
  );
  return String(value);
}

export function includeOf(tasks: readonly DevTask[], file: string): DevTask {
  const found = tasks.find(
    (task) => task["ansible.builtin.include_tasks"] === file,
  );
  assert.ok(found, `tasks/main.yaml needs the task that includes ${file}`);
  return found;
}

export function refusalOf(tasks: readonly DevTask[]): DevTask {
  const found = tasks.find(
    (task) =>
      task["ansible.builtin.assert"] !== undefined &&
      JSON.stringify(task).includes(REMOVE_FLAG),
  );
  assert.ok(found, "tasks/main.yaml needs the assert that refuses both flags");
  return found;
}

export function assertOnRegister(
  tasks: readonly DevTask[],
  reader: DevTask,
): DevTask {
  const register = reader.register;
  assert.ok(register, `task "${reader.name}" needs a register key`);
  const found = tasks.find(
    (task) =>
      task["ansible.builtin.assert"] !== undefined &&
      JSON.stringify(task["ansible.builtin.assert"].that).includes(register),
  );
  assert.ok(found, `the role needs an assert on ${register}`);
  return found;
}

export function assertReads(task: DevTask): void {
  assert.ok(
    isReader(task),
    `task "${task.name}" must only read: give it check_mode: false and changed_when: false`,
  );
}

function guardedEach(
  tasks: readonly DevTask[],
  guards: readonly string[],
  file: string,
): void {
  for (const task of tasks) {
    for (const guard of guards) {
      assert.ok(
        conditionsOf(task).includes(guard),
        `task "${task.name}" in ${file} needs the guard ${guard}, so a run with the default false skips it`,
      );
    }
  }
}

async function assertDefaultsAndPins(): Promise<void> {
  const defaults = await readDefaults();
  assert.equal(defaults[FLAG], false);
  assert.equal(defaults[REMOVE_FLAG], false);
  assert.equal(defaults[`${FLAG}_version`], VERSION);
  assert.equal(defaults[`${FLAG}_url`], URL);
  assert.equal(defaults[`${FLAG}_sha256`], SHA256);
}

export async function assertEveryTaskIsGuarded(): Promise<void> {
  await assertDefaultsAndPins();
  const main = await readSteps(MAIN_TASKS_FILE);
  const install = includeOf(main, "firecracker.yaml");
  const undo = includeOf(main, "firecracker-undo.yaml");
  const refusal = refusalOf(main);
  assert.deepEqual(conditionsOf(install), [INSTALL_GUARD]);
  assert.deepEqual(conditionsOf(undo), REMOVE_GUARDS);
  assert.deepEqual(
    main
      .filter((task) => JSON.stringify(task).includes("firecracker"))
      .filter((task) => ![install, undo, refusal].includes(task))
      .map((task) => task.name),
    [],
    "tasks/main.yaml may hold only the two includes and one assert for the Firecracker step; move each other task into firecracker.yaml or firecracker-undo.yaml",
  );
  assert.ok(
    main.indexOf(includeOf(main, "devmapper.yaml")) < main.indexOf(install),
    "the Firecracker install must come after the pool install in tasks/main.yaml",
  );
  assert.ok(
    main.indexOf(undo) < main.indexOf(includeOf(main, "devmapper-undo.yaml")),
    "the Firecracker undo must come before the pool undo in tasks/main.yaml",
  );
  guardedEach(await readSteps(INSTALL_FILE), [INSTALL_GUARD], INSTALL_FILE);
  guardedEach(await readSteps(UNDO_FILE), REMOVE_GUARDS, UNDO_FILE);
}
