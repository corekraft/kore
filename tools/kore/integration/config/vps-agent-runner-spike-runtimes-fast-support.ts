import assert from "node:assert/strict";
import { parse } from "yaml";
import {
  ROLE,
  readDefaults,
  readList,
  readText,
} from "./vps-agent-runner-spike-kata-support.js";

export const NAMES = ["clh", "dragonball", "runsc"] as const;
export const MAIN_FILE = `${ROLE}/tasks/main.yaml`;
export const INSTALL_NAME = "runtimes-fast.yaml";
export const UNDO_NAME = "runtimes-fast-undo.yaml";
export const INSTALL_FILE = `${ROLE}/tasks/${INSTALL_NAME}`;
export const UNDO_FILE = `${ROLE}/tasks/${UNDO_NAME}`;
export const DROPIN_TEMPLATE = "runtime-dropin.toml.j2";
export const CLASS_TEMPLATE = "runtime-runtimeclass.yaml.j2";
export const TOML_TEMPLATE = "runsc.toml.j2";
export const KATA = "spike_runtime.kind == 'kata'";
export const GVISOR = "spike_runtime.kind == 'gvisor'";
export const CACHE_DIR = "/var/cache/kore/gvisor";
export const BIN_DIR = "/usr/local/bin";
export const KATA_CACHE_DIR = "/var/cache/kore/kata";
export const CHECK_MODE_ONLY = "not ansible_check_mode";
export const RESTART_HANDLER = "Restart k3s of the agent runner spike";
export const DROPIN_DIR =
  "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d";
export const GVISOR_SHA512 = [
  "0017f87e94d855d103158a2d506933ba9ea047010d3edeaba5c8e93a6813a18c",
  "5fdb0e9e6c98b9605d8e8377244a121a9937eb0aec4154b4fa6d3c3bef6c51fb",
].join("");

export interface Step {
  readonly name?: string;
  readonly when?: string | readonly string[];
  readonly loop?: string | readonly string[];
  readonly vars?: Readonly<Record<string, string>>;
  readonly notify?: string;
  readonly check_mode?: boolean;
  readonly changed_when?: boolean | string;
  readonly failed_when?: string;
  readonly register?: string;
  readonly [module: string]: unknown;
}

export interface RuntimeClass {
  readonly handler: string;
  readonly dropin: string;
  readonly runtime_type: string;
  readonly config: string;
  readonly source?: string;
  readonly platform?: string;
}

export interface Runtime {
  readonly kind: "kata" | "gvisor";
  readonly flag: string;
  readonly install: string;
  readonly remove: string;
  readonly required_files?: readonly string[];
  readonly config_keys?: readonly string[];
  readonly classes: readonly RuntimeClass[];
}

export type Context = Record<string, unknown>;

export async function readSteps(file: string): Promise<Step[]> {
  return (await readList(file)) as unknown as Step[];
}

export function conditionsOf(step: Step): string[] {
  if (step.when === undefined) {
    return [];
  }
  return typeof step.when === "string" ? [step.when] : [...step.when];
}

export function moduleOf(step: Step): string {
  return (
    Object.keys(step).find((key) => key.startsWith("ansible.builtin.")) ?? ""
  );
}

export function argsOf(step: Step): Record<string, string> {
  return (step[moduleOf(step)] ?? {}) as Record<string, string>;
}

export function cmdOf(step: Step): string {
  return argsOf(step)["cmd"] ?? "";
}

function resolve(node: unknown, defaults: Context): unknown {
  if (typeof node === "string") {
    return interpolate(node, defaults);
  }
  if (Array.isArray(node)) {
    return node.map((entry) => resolve(entry, defaults));
  }
  if (node !== null && typeof node === "object") {
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [
        key,
        resolve(value, defaults),
      ]),
    );
  }
  return node;
}

export async function readRuntimes(): Promise<Record<string, Runtime>> {
  const defaults = await readDefaults();
  const runtimes = defaults["agent_runner_spike_fast_runtimes"];
  assert.ok(
    runtimes !== null && typeof runtimes === "object",
    "defaults/main.yaml needs the mapping agent_runner_spike_fast_runtimes with one entry for each of clh, dragonball and runsc",
  );
  return resolve(runtimes, defaults) as Record<string, Runtime>;
}

function lookup(context: Context, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (node, key) => (node as Context | undefined)?.[key],
      context,
    );
}

const FILTERED = /\{\{ ([\w.]+)(?: \| (trim|default\([\w.]+\)))? \}\}/g;

export function interpolate(text: string, context: Context): string {
  let current = text;
  for (let pass = 0; pass < 6; pass += 1) {
    current = current.replace(
      FILTERED,
      (match, path: string, filter?: string) => {
        const fallback = /^default\(([\w.]+)\)$/.exec(filter ?? "")?.[1];
        const value = lookup(context, path) ?? lookup(context, fallback ?? "");
        if (typeof value !== "string" && typeof value !== "number") {
          return match;
        }
        return filter === "trim" ? String(value).trim() : String(value);
      },
    );
  }
  return current;
}

export async function contextOf(
  runtime: Runtime,
  item?: RuntimeClass,
): Promise<Context> {
  return { ...(await readDefaults()), spike_runtime: runtime, item };
}

export async function render(
  template: string,
  context: Context,
): Promise<string> {
  const text = await readText(`${ROLE}/templates/${template}`);
  const kept = text.replace(
    /^\{% if ([\w.]+) == '(\w+)' %\}\n([\s\S]*?)^\{% endif %\}\n/gm,
    (_block, path: string, value: string, body: string) =>
      lookup(context, path) === value ? body : "",
  );
  const rendered = interpolate(kept, context);
  assert.ok(
    !rendered.includes("{{") && !rendered.includes("{%"),
    `${template} uses a Jinja form that the spec cannot render; use only {{ a.b }} and {% if a.b == 'x' %} blocks`,
  );
  return rendered;
}

function loopItems(step: Step, context: Context): unknown[] {
  const loop = step.loop;
  if (loop === undefined) {
    return [undefined];
  }
  if (typeof loop !== "string") {
    return loop.map((entry) => interpolate(entry, context));
  }
  const items = lookup(context, /\{\{ ([\w.]+) \}\}/.exec(loop)?.[1] ?? "");
  assert.ok(
    Array.isArray(items),
    `task "${step.name}" loops over something the spec cannot read: ${loop}`,
  );
  return items as unknown[];
}

export async function expand(
  step: Step,
  runtime: Runtime,
  field: string,
): Promise<string[]> {
  const context = await contextOf(runtime);
  return loopItems(step, context).map((item) =>
    interpolate(argsOf(step)[field] ?? "", { ...context, item }),
  );
}

export function assertOf(step: Step): { that?: string; fail_msg?: string } {
  return (step["ansible.builtin.assert"] ?? {}) as {
    that?: string;
    fail_msg?: string;
  };
}

export function appliesTo(step: Step, runtime: Runtime): boolean {
  return conditionsOf(step).every((condition) => {
    const kind = /^spike_runtime\.kind == '(\w+)'$/.exec(condition)?.[1];
    return kind === undefined || kind === runtime.kind;
  });
}

export async function classesOf(): Promise<Runtime[]> {
  const runtimes = await readRuntimes();
  return NAMES.map((name) => {
    const runtime = runtimes[name];
    assert.ok(
      runtime,
      `agent_runner_spike_fast_runtimes needs the key ${name}`,
    );
    return runtime;
  });
}

export function inOrder(
  steps: readonly Step[],
  list: readonly Step[],
): number[] {
  return list.map((step) => steps.indexOf(step));
}

export function parseObject(text: string): Record<string, unknown> {
  return parse(text) as Record<string, unknown>;
}
