import assert from "node:assert/strict";
import {
  ROLE,
  commandOf,
  conditionsOf,
  indexOfTask,
  readDefaults,
  readList,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

export const SMOLVM_TASKS_NAME = "smolvm.yaml";
export const SMOLVM_TASKS_FILE = `${ROLE}/tasks/${SMOLVM_TASKS_NAME}`;
export const UNDO_TASKS_NAME = "smolvm-undo.yaml";
export const UNDO_TASKS_FILE = `${ROLE}/tasks/${UNDO_TASKS_NAME}`;
export const DROPIN_TEMPLATE = `${ROLE}/templates/smolvm-containerd-dropin.toml.j2`;
export const UNIT_TEMPLATE = `${ROLE}/templates/smolvm-k3s-unit.conf.j2`;
export const UNIT_NAME = "smolvm-k3s-unit.conf.j2";
export const UNIT_DIR = "/etc/systemd/system/k3s.service.d";
export const UNIT_DEST = `${UNIT_DIR}/smolvm.conf`;
export const BOOT_BINARY_VAR = `${"{{ agent_runner_spike_smolvm_data_dir }}"}/smolvm-vmm`;
export const RUNTIMECLASS_TEMPLATE = `${ROLE}/templates/smolvm-runtimeclass.yaml.j2`;
export const INSTALL_FLAG = "agent_runner_spike_smolvm";
export const REMOVE_FLAG = `${INSTALL_FLAG}_remove`;
export const GUARD = `${INSTALL_FLAG} | bool`;
export const REMOVE_CONDITIONS = [
  `${REMOVE_FLAG} | bool`,
  `not (${INSTALL_FLAG} | bool)`,
];
export const VERSION = "1.43.0";
export const SHA256 =
  "fbd414859cc83a9b740114c293dfe9c85d01d9c16bb91eddfaeb813bd3e57b29";
export const URL = `https://github.com/smol-machines/smolvm/releases/download/v${VERSION}/smolvm-${VERSION}-linux-x86_64.tar.gz`;
export const CLASS_NAME = "smolvm";
export const SHIM = "/usr/local/bin/containerd-shim-smolvm-v2";
export const DROPIN_DEST =
  "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d/10-smolvm.toml";
export const PREFIX_VAR = "{{ agent_runner_spike_smolvm_prefix }}";
export const DATA_VAR = "{{ agent_runner_spike_smolvm_data_dir }}";
export const CACHE_VAR = "{{ agent_runner_spike_smolvm_cache_dir }}";
export const SHIM_VAR = "{{ agent_runner_spike_smolvm_shim }}";
export const MARKER = `${PREFIX_VAR}/.kore-version`;
export const TARBALL = `${CACHE_VAR}/smolvm-{{ agent_runner_spike_smolvm_version }}-linux-x86_64.tar.gz`;
export const LOOKUP = (name: string) =>
  `{{ lookup('ansible.builtin.template', '${name}') }}`;

async function readNonEmpty(file: string): Promise<Task[]> {
  const tasks = await readList(file);
  assert.ok(tasks.length > 0, `${file} holds no task`);
  return tasks;
}

export const readInstall = () => readNonEmpty(SMOLVM_TASKS_FILE);
export const readUndo = () => readNonEmpty(UNDO_TASKS_FILE);

export function statOf(tasks: readonly Task[], fragment: string): Task {
  const found = tasks.find((task) =>
    (task["ansible.builtin.stat"]?.path ?? "").includes(fragment),
  );
  assert.ok(found, `needs one ansible.builtin.stat task on ${fragment}`);
  return found;
}

export function assertOn(tasks: readonly Task[], fragment: string): Task {
  const found = tasks.find((task) =>
    JSON.stringify(task["ansible.builtin.assert"] ?? {}).includes(fragment),
  );
  assert.ok(found, `needs one ansible.builtin.assert task on ${fragment}`);
  return found;
}

export function commandStarting(tasks: readonly Task[], start: string): Task {
  const found = tasks.find((task) => commandOf(task).startsWith(start));
  assert.ok(found, `needs one command task that starts with ${start}`);
  return found;
}

export function removesPath(tasks: readonly Task[], path: string): Task {
  const found = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.state === "absent" &&
      task["ansible.builtin.file"]?.path === path,
  );
  assert.ok(found, `needs one file task with state: absent on ${path}`);
  return found;
}

export function inOrder(tasks: readonly Task[], ...items: Task[]): void {
  for (let at = 1; at < items.length; at += 1) {
    const [before, after] = [items[at - 1]!, items[at]!];
    assert.ok(
      indexOfTask(tasks, before) < indexOfTask(tasks, after),
      `task "${after.name}" must come after task "${before.name}"`,
    );
  }
}

export function failsWith(task: Task, ...words: string[]): void {
  const message = task["ansible.builtin.assert"]?.fail_msg ?? "";
  for (const word of words) {
    assert.ok(message.includes(word), `task "${task.name}" must name ${word}`);
  }
  assert.ok(
    message.length > 60 && /(enable|install|remove|delete|set) /i.test(message),
    `task "${task.name}" needs a fail_msg that says what to do`,
  );
}

export function onlyReads(tasks: readonly Task[], last: Task): void {
  for (const task of tasks.slice(0, indexOfTask(tasks, last) + 1)) {
    const module = Object.keys(task).find((key) =>
      key.startsWith("ansible.builtin."),
    );
    const reads =
      module === "ansible.builtin.assert" ||
      (module === "ansible.builtin.stat" && task.check_mode === false) ||
      (module === "ansible.builtin.command" &&
        task.check_mode === false &&
        task.changed_when === false);
    assert.ok(
      reads,
      `task "${task.name}" runs before the checks end, so it may only read`,
    );
  }
}

export type SystemdTask = Task & {
  readonly "ansible.builtin.systemd"?: { readonly daemon_reload?: boolean };
};

export function reloadsSystemd(task: Task): boolean {
  return (
    (task as SystemdTask)["ansible.builtin.systemd"]?.daemon_reload === true
  );
}

export function resolveVars(
  text: string,
  defaults: Record<string, unknown>,
): string {
  return text.replace(/\{\{ (\w+) \}\}/g, (_m, name: string) =>
    String(defaults[name]),
  );
}

export function writtenPaths(tasks: readonly Task[]): string[] {
  return tasks
    .flatMap((task) => [
      task["ansible.builtin.copy"]?.dest,
      task["ansible.builtin.template"]?.dest,
      task["ansible.builtin.get_url"]?.dest,
      task["ansible.builtin.command"]?.creates,
    ])
    .filter((path): path is string => path !== undefined);
}

export function guardsOnCheckMode(tasks: readonly Task[]): string[] {
  return tasks
    .filter((task) =>
      conditionsOf(task).some((c) => c.includes("ansible_check_mode")),
    )
    .map(
      (task) => Object.keys(task).find((k) => k.startsWith("ansible.")) ?? "",
    );
}

export function assertPins(defaults: Record<string, unknown>): void {
  const pins = {
    version: VERSION,
    url: URL,
    sha256: SHA256,
    cache_dir: "/var/cache/kore/smolvm",
  };
  for (const [name, value] of Object.entries(pins)) {
    assert.equal(defaults[`${INSTALL_FLAG}_${name}`], value);
  }
}

const FORBIDDEN_EDITS = [
  /\/etc\/systemd(?!\/system\/k3s\.service\.d)/,
  /(?<![\w-])\/etc\/containerd/,
  /install-k8s-runtime\.sh/,
  /install-smolvm-k3s/,
  /config\.toml\.tmpl/,
  /ansible\.builtin\.service/,
  /systemctl/,
];

export function assertNoUnitOrScriptEdits(tasks: readonly Task[]): void {
  for (const pattern of FORBIDDEN_EDITS) {
    assert.ok(
      !pattern.test(JSON.stringify(tasks)),
      `the install must not touch ${pattern.source}; containerd changes only through ${DROPIN_DEST}`,
    );
  }
}

export async function assertRemovesWhatTheInstallWrote(
  undo: readonly Task[],
): Promise<void> {
  const defaults = await readDefaults();
  const removed = [PREFIX_VAR, DATA_VAR, CACHE_VAR, SHIM_VAR]
    .map((path) => removesPath(undo, path))
    .map((task) =>
      resolveVars(task["ansible.builtin.file"]?.path ?? "", defaults),
    );
  removed.push(DROPIN_DEST, UNIT_DEST);
  for (const written of writtenPaths(await readInstall())) {
    const path = resolveVars(written, defaults);
    assert.ok(
      removed.some((item) => path === item || path.startsWith(`${item}/`)),
      `the install writes ${path}, and ${UNDO_TASKS_NAME} does not remove it`,
    );
  }
  assert.ok(
    !/modprobe|rmmod|apt|systemctl/.test(JSON.stringify(undo)),
    "the undo must not unload a module, remove a package or call systemctl",
  );
}
