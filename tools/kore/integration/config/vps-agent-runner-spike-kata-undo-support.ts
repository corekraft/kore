import assert from "node:assert/strict";
import { parse } from "yaml";
import {
  KATA_TASKS_FILE,
  ROLE,
  commandOf,
  readDefaults,
  readList,
  readText,
  renderTemplate,
  RUNTIMECLASS_TEMPLATE,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

export const UNDO_TASKS_NAME = "kata-undo.yaml";
export const UNDO_TASKS_FILE = `${ROLE}/tasks/${UNDO_TASKS_NAME}`;
export const REMOVE_FLAG = "agent_runner_spike_kata_remove";
export const REMOVE_CONDITIONS = [
  `${REMOVE_FLAG} | bool`,
  "not (agent_runner_spike_kata | bool)",
];
export const K3S_BINARY = "/usr/local/bin/k3s";
export const K3S_EXISTS = "spike_kata_k3s_binary.stat.exists";
export const DROPIN_FOLDER =
  "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d";
export const KEPT_PATHS = [DROPIN_FOLDER];

export interface ApiObject {
  readonly kind: string;
  readonly name: string;
}

export interface InstallWrites {
  readonly paths: string[];
  readonly objects: ApiObject[];
  readonly unclassified: string[];
}

export function resolveVariables(
  text: string,
  defaults: Record<string, unknown>,
): string {
  let current = text;
  for (let pass = 0; pass < 5; pass += 1) {
    current = current.replace(/\{\{ (\w+) \}\}/g, (match, name: string) => {
      const value = defaults[name];
      return typeof value === "string" ? value : match;
    });
  }
  return current;
}

export function covers(removed: string, written: string): boolean {
  return written === removed || written.startsWith(`${removed}/`);
}

const KNOWN_MODULES = [
  "ansible.builtin.apt",
  "ansible.builtin.assert",
  "ansible.builtin.command",
  "ansible.builtin.copy",
  "ansible.builtin.file",
  "ansible.builtin.get_url",
  "ansible.builtin.include_tasks",
  "ansible.builtin.stat",
  "ansible.builtin.template",
];

function isUnpack(command: string): boolean {
  return command.startsWith("tar ");
}

export function isReadOnly(task: Task): boolean {
  return task.check_mode === false;
}

async function objectFromTemplate(file: string): Promise<ApiObject> {
  const object: unknown = parse(await renderTemplate(file));
  const { kind, metadata } = object as {
    kind: string;
    metadata: { name: string };
  };
  return { kind, name: metadata.name };
}

async function objectOf(task: Task): Promise<ApiObject> {
  const stdin = task["ansible.builtin.command"]?.stdin ?? "";
  const template = /lookup\('ansible\.builtin\.template', '([^']+)'\)/.exec(
    stdin,
  )?.[1];
  assert.ok(
    template,
    `task "${task.name}" applies an object; its stdin must be one lookup of a template of the role`,
  );
  return objectFromTemplate(`${ROLE}/templates/${template}`);
}

function pathsOf(task: Task, defaults: Record<string, unknown>): string[] {
  const written = [
    task["ansible.builtin.copy"]?.dest,
    task.vars?.["spike_config_copy"],
    task["ansible.builtin.template"]?.dest,
    task["ansible.builtin.get_url"]?.dest,
    task["ansible.builtin.command"]?.creates,
    task["ansible.builtin.file"]?.state === "absent"
      ? undefined
      : task["ansible.builtin.file"]?.path,
  ];
  return written
    .filter((path): path is string => path !== undefined)
    .map((path) => resolveVariables(path, defaults));
}

function moduleOf(task: Task): string {
  return (
    Object.keys(task).find((key) => key.startsWith("ansible.builtin.")) ?? ""
  );
}

export async function readInstallWrites(): Promise<InstallWrites> {
  const defaults = await readDefaults();
  const tasks = await readList(KATA_TASKS_FILE);
  const paths: string[] = [];
  const objects: ApiObject[] = [];
  const unclassified: string[] = [];
  for (const task of tasks) {
    const command = commandOf(task);
    if (!KNOWN_MODULES.includes(moduleOf(task))) {
      unclassified.push(`${task.name}: the module ${moduleOf(task)}`);
    } else if (command === "k3s kubectl apply -f -") {
      objects.push(await objectOf(task));
    } else if (
      command.startsWith("modprobe ") ||
      command.startsWith("k3s kubectl delete ")
    ) {
      continue;
    } else if (command !== "" && !isReadOnly(task) && !isUnpack(command)) {
      unclassified.push(`${task.name}: ${command}`);
    } else {
      paths.push(...pathsOf(task, defaults));
    }
  }
  return { paths, objects, unclassified };
}

export async function readRuntimeClass(): Promise<ApiObject> {
  return objectFromTemplate(RUNTIMECLASS_TEMPLATE);
}

export async function readUndoText(): Promise<string> {
  return readText(UNDO_TASKS_FILE);
}
