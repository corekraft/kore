import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

export const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
export const DEFAULTS_FILE = `${ROLE}/defaults/main.yaml`;
export const MAIN_TASKS_FILE = `${ROLE}/tasks/main.yaml`;
export const KATA_TASKS_NAME = "kata.yaml";
export const KATA_TASKS_FILE = `${ROLE}/tasks/${KATA_TASKS_NAME}`;
export const HANDLERS_FILE = `${ROLE}/handlers/main.yaml`;
export const DROPIN_TEMPLATE = `${ROLE}/templates/kata-containerd-dropin.toml.j2`;
export const RUNTIMECLASS_TEMPLATE = `${ROLE}/templates/kata-runtimeclass.yaml.j2`;
export const KATA_GUARD = "agent_runner_spike_kata | bool";
export const VERSION = "4.5.0";
export const SHA256 =
  "959bbddf993cfb1d6ea2be6f1247f580d0ce6a27e6e1f63a9622b0cb751e10ad";
export const URL = `https://github.com/kata-containers/kata-containers/releases/download/${VERSION}/kata-static-${VERSION}-amd64.tar.zst`;
export const PREFIX = "/opt/kata";
export const HANDLER_NAME = "kata-qemu-runtime-rs";
export const SHIM = `${PREFIX}/runtime-rs/bin/containerd-shim-kata-v2`;
export const QEMU_TOML = `${PREFIX}/share/defaults/kata-containers/runtime-rs/configuration-qemu-runtime-rs.toml`;
export const QEMU_COPY = `${PREFIX}/share/kore/runtime-rs/configuration-qemu-runtime-rs.toml`;
export const DROPIN_DEST =
  "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d/10-kata-qemu-runtime-rs.toml";
export const MODULES_FILE = "/etc/modules-load.d/kata-containers.conf";
export const MODULES = ["vhost_vsock", "vhost_net", "tun"];
export const MARKER = "{{ agent_runner_spike_kata_prefix }}/.kore-version";
export const TARBALL =
  "{{ agent_runner_spike_kata_cache_dir }}/kata-static-{{ agent_runner_spike_kata_version }}-amd64.tar.zst";
export const UNPACK = `tar --zstd -xf ${TARBALL} -C /`;
export const RESTART_HANDLER = "Restart k3s of the agent runner spike";
export const MIN_FREE_BYTES = 6 * 1024 ** 3;

export interface Task {
  readonly name?: string;
  readonly when?: string | readonly string[];
  readonly notify?: string;
  readonly check_mode?: boolean;
  readonly changed_when?: boolean | string;
  readonly failed_when?: boolean | string;
  readonly listen?: string;
  readonly loop?: readonly string[];
  readonly vars?: Readonly<Record<string, string>>;
  readonly register?: string;
  readonly "ansible.builtin.include_tasks"?: string;
  readonly "ansible.builtin.apt"?: {
    readonly name?: string;
    readonly state?: string;
  };
  readonly "ansible.builtin.assert"?: {
    readonly that?: string | readonly string[];
    readonly fail_msg?: string;
  };
  readonly "ansible.builtin.stat"?: { readonly path?: string };
  readonly "ansible.builtin.file"?: {
    readonly path?: string;
    readonly state?: string;
  };
  readonly "ansible.builtin.copy"?: {
    readonly dest?: string;
    readonly content?: string;
  };
  readonly "ansible.builtin.get_url"?: {
    readonly url?: string;
    readonly dest?: string;
    readonly checksum?: string;
  };
  readonly "ansible.builtin.template"?: {
    readonly src?: string;
    readonly dest?: string;
  };
  readonly "ansible.builtin.service"?: {
    readonly name?: string;
    readonly state?: string;
  };
  readonly "ansible.builtin.command"?: {
    readonly cmd?: string;
    readonly stdin?: string;
    readonly creates?: string;
  };
}

export async function readText(file: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, file), "utf8");
}

export async function readList(file: string): Promise<Task[]> {
  const value: unknown = parse(await readText(file));
  assert.ok(
    Array.isArray(value),
    `${file} must hold a YAML list, with one item per line that starts with a dash`,
  );
  return value as Task[];
}

export async function readDefaults(): Promise<Record<string, unknown>> {
  const value: unknown = parse(await readText(DEFAULTS_FILE));
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${DEFAULTS_FILE} must hold a YAML mapping of role variables`,
  );
  return value as Record<string, unknown>;
}

export function conditionsOf(task: Task): string[] {
  if (task.when === undefined) {
    return [];
  }
  return typeof task.when === "string" ? [task.when] : [...task.when];
}

export function commandOf(task: Task): string {
  return task["ansible.builtin.command"]?.cmd ?? "";
}

export function findTask(tasks: readonly Task[], fragment: string): Task {
  const found = tasks.find((task) => JSON.stringify(task).includes(fragment));
  assert.ok(found, `${KATA_TASKS_FILE} needs one task that holds ${fragment}`);
  return found;
}

export function indexOfTask(tasks: readonly Task[], task: Task): number {
  return tasks.indexOf(task);
}

export async function renderTemplate(file: string): Promise<string> {
  const defaults = await readDefaults();
  const text = await readText(file);
  let rendered = text;
  for (let pass = 0; pass < 5; pass += 1) {
    rendered = rendered.replace(/\{\{ (\w+) \}\}/g, (_match, name: string) => {
      const value = defaults[name];
      assert.ok(
        typeof value === "string",
        `${file} uses {{ ${name} }}, and ${DEFAULTS_FILE} must give ${name} as a string`,
      );
      return value;
    });
  }
  assert.ok(
    !rendered.includes("{{") && !rendered.includes("{%"),
    `${file} may use only the plain variables of ${DEFAULTS_FILE}, in the form {{ name }}`,
  );
  return rendered;
}

export function turnedOffByDefaults(
  condition: string,
  defaults: Record<string, unknown>,
): boolean {
  const plain = /^(\w+) \| bool$/.exec(condition.trim());
  return plain?.[1] !== undefined && defaults[plain[1]] === false;
}

export async function roleFiles(): Promise<string[]> {
  const root = await findRoot();
  const found: string[] = [];
  for (const entry of await readdir(join(root, ROLE), {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isFile()) {
      found.push(join(entry.parentPath, entry.name));
    }
  }
  return found;
}

export const CACHE_DIR = "{{ agent_runner_spike_kata_cache_dir }}";
export const DROPIN_DIR =
  "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d";
export const CHECK_MODE_NAME = "ansible_check_mode";

export function createsFolder(tasks: readonly Task[], path: string): Task {
  const found = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.state === "directory" &&
      task["ansible.builtin.file"]?.path === path,
  );
  assert.ok(
    found,
    `${KATA_TASKS_FILE} needs one task that creates the folder ${path} with ansible.builtin.file and state: directory`,
  );
  return found;
}

export function folderGuard(folder: Task): string {
  assert.ok(
    folder.register !== undefined,
    `task "${folder.name}" needs a register key, so the task that writes into its folder can read whether the folder is still to be created`,
  );
  return `not (${CHECK_MODE_NAME} and ${folder.register}.changed)`;
}

export function mentionsCheckMode(task: Task): boolean {
  return conditionsOf(task).some((condition) =>
    condition.includes(CHECK_MODE_NAME),
  );
}
