import assert from "node:assert/strict";
import { parse } from "yaml";
import {
  MAIN_TASKS_FILE,
  ROLE,
  conditionsOf,
  indexOfTask,
  readDefaults,
  readList,
  readText,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

export { ROLE, conditionsOf, indexOfTask, readDefaults, readList, readText };
export { MAIN_TASKS_FILE };
export type { Task };

export const INSTALL_FILE = `${ROLE}/tasks/devmapper.yaml`;
export const UNDO_FILE = `${ROLE}/tasks/devmapper-undo.yaml`;
export const HANDLERS_FILE = `${ROLE}/handlers/main.yaml`;
export const SCRIPT_TEMPLATE = `${ROLE}/templates/devmapper.sh.j2`;
export const UNIT_TEMPLATE = `${ROLE}/templates/devmapper.service.j2`;
export const DROPIN_TEMPLATE = `${ROLE}/templates/devmapper-dropin.toml.j2`;
export const INSTALL_FLAG = "agent_runner_spike_devmapper";
export const REMOVE_FLAG = `${INSTALL_FLAG}_remove`;
export const INSTALL_GUARD = `${INSTALL_FLAG} | bool`;
export const REMOVE_GUARDS = [
  `${REMOVE_FLAG} | bool`,
  `not (${INSTALL_FLAG} | bool)`,
];
export const DIR_VAR = "{{ agent_runner_spike_devmapper_dir }}";
export const POOL_VAR = "{{ agent_runner_spike_devmapper_pool }}";
export const DIR = "/var/lib/kore/agent-runner-spike/devmapper";
export const POOL = "kata-spike-pool";
export const SCRIPT_PATH = "/usr/local/sbin/kore-agent-runner-spike-devmapper";
export const UNIT_NAME = "kore-agent-runner-spike-devmapper.service";
export const UNIT_PATH = `/etc/systemd/system/${UNIT_NAME}`;
export const MODULES_FILE =
  "/etc/modules-load.d/kore-agent-runner-spike-devmapper.conf";
export const SHARED_DROPIN_DIR = "{{ agent_runner_spike_dropin_dir }}";
export const DROPIN_DEST = `${SHARED_DROPIN_DIR}/20-devmapper.toml`;
export const RESTART_HANDLER = "Restart k3s of the agent runner spike";
export const COMMANDS = ["dmsetup", "losetup", "truncate", "modprobe"];
export const MODULES = ["loop", "dm_thin_pool"];
export const CHECK_MODE = "ansible_check_mode";
export const FORBIDDEN_NAMES = [
  /lvm|lvcreate|lvremove|vgcreate|vgremove|pvcreate|lvs\b|vgs\b|pvs\b/,
  /\/dev\/mapper/,
  /\/dev\/(sd|vd|hd|xvd|nvme|mmcblk|md|dm-)/,
  /thin_check/,
  /mkfs/,
  /ansible\.builtin\.apt|apt-get/,
  /remove_all|--detach-all|losetup +(-D|--detach-all)/,
  /rmmod|modprobe +-r/,
];

export type DevTask = Task & {
  readonly "ansible.builtin.systemd"?: {
    readonly name?: string;
    readonly state?: string;
    readonly enabled?: boolean;
    readonly daemon_reload?: boolean;
  };
  readonly "ansible.builtin.meta"?: string;
  readonly loop?: unknown;
};

export type ModuleKey = Extract<keyof DevTask, `ansible.${string}`>;

export const readInstall = () => readNonEmpty(INSTALL_FILE);
export const readUndo = () => readNonEmpty(UNDO_FILE);
export const readMain = () => readNonEmpty(MAIN_TASKS_FILE);

async function readNonEmpty(file: string): Promise<DevTask[]> {
  const tasks: unknown = parse(await readText(file));
  assert.ok(
    isTaskList(tasks) && tasks.length > 0,
    `${file} must hold a YAML list with at least one task. Add the tasks of the devmapper step to it.`,
  );
  return tasks;
}

function isTaskList(value: unknown): value is DevTask[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item !== null && typeof item === "object" && !Array.isArray(item),
    )
  );
}

export function commandOf(task: DevTask): string {
  return task["ansible.builtin.command"]?.cmd ?? "";
}

export function moduleOf(task: DevTask): string {
  const module = Object.keys(task).find((key) => key.startsWith("ansible."));
  assert.ok(module, `task "${task.name}" names no ansible module`);
  return module;
}

export function isReader(task: DevTask): boolean {
  const module = moduleOf(task);
  if (module === "ansible.builtin.assert") {
    return true;
  }
  if (module === "ansible.builtin.stat") {
    return task.check_mode === false;
  }
  return (
    module === "ansible.builtin.command" &&
    task.check_mode === false &&
    task.changed_when === false
  );
}

export function taskMentioning(
  tasks: readonly DevTask[],
  fragment: string,
  module?: ModuleKey,
): DevTask {
  const found = tasks.find(
    (task) =>
      JSON.stringify(task).includes(fragment) &&
      (module === undefined || task[module] !== undefined),
  );
  assert.ok(found, `needs one task that holds ${fragment}`);
  return found;
}

export function failsWith(task: DevTask, ...words: string[]): void {
  const message = task["ansible.builtin.assert"]?.fail_msg ?? "";
  for (const word of words) {
    assert.ok(
      message.includes(word),
      `task "${task.name}" needs a fail_msg that names ${word}`,
    );
  }
  assert.ok(
    message.length > 60 && /(install|remove|delete|set|stop) /i.test(message),
    `task "${task.name}" needs a fail_msg that says what to do`,
  );
}

export function renderText(
  text: string,
  defaults: Record<string, unknown>,
  overrides: Record<string, string> = {},
): string {
  const rendered = text.replace(/\{\{ (\w+) \}\}/g, (_match, name: string) => {
    const value = overrides[name] ?? defaults[name];
    assert.ok(
      typeof value === "string",
      `a template uses {{ ${name} }}, and the defaults file must give ${name} as a string`,
    );
    return value;
  });
  assert.ok(
    !rendered.includes("{{") && !rendered.includes("{%"),
    "a template may use only the plain variables of the defaults file, in the form {{ name }}",
  );
  return rendered;
}

export function assertInOrder(
  tasks: readonly DevTask[],
  ...items: DevTask[]
): void {
  for (let at = 1; at < items.length; at += 1) {
    const [before, after] = [items[at - 1]!, items[at]!];
    assert.ok(
      indexOfTask(tasks, before) < indexOfTask(tasks, after),
      `task "${after.name}" must come after task "${before.name}"`,
    );
  }
}

export function assertOnlyReadsBefore(
  tasks: readonly DevTask[],
  last: DevTask,
): void {
  for (const task of tasks.slice(0, indexOfTask(tasks, last) + 1)) {
    assert.ok(
      isReader(task),
      `task "${task.name}" runs before the last check, so it may only read: give it check_mode: false and changed_when: false, or make it an assert`,
    );
  }
}
