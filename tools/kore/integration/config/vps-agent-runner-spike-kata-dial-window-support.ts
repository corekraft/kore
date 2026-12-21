import assert from "node:assert/strict";
import {
  DEFAULTS_FILE,
  KATA_TASKS_FILE,
  PREFIX,
  ROLE,
  readDefaults,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  INSTALL_FILE,
  argsOf,
  moduleOf,
  readSteps,
  type Step,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

export const COPY_NAME = "kata-config-copy.yaml";
export const COPY_FILE = `${ROLE}/tasks/${COPY_NAME}`;
export const QEMU_GUARD = "agent_runner_spike_kata | bool";
export const FAST_GUARD = "spike_runtime.kind == 'kata'";
export const SOURCE_VAR = "{{ spike_config_source }}";
export const COPY_VAR = "{{ spike_config_copy }}";
export const DEFAULT_DIR = `${PREFIX}/share/defaults/kata-containers/runtime-rs`;
export const COPY_DIR = `${PREFIX}/share/kore/runtime-rs`;
export const DEFAULT_FILES = {
  "kata-qemu-runtime-rs": `${DEFAULT_DIR}/configuration-qemu-runtime-rs.toml`,
  "kata-clh-runtime-rs": `${DEFAULT_DIR}/configuration-clh-runtime-rs.toml`,
  "kata-dragonball": `${DEFAULT_DIR}/configuration-dragonball.toml`,
} as const;
export const FIXTURE = [
  "[hypervisor.qemu]",
  'path = "/opt/kata/bin/qemu-system-x86_64"',
  "default_vcpus = 1",
  "",
  "[agent.kata]",
  "dial_timeout_ms = 10",
  "# reconnect_timeout_ms = 3000 is the line that the shim raises to 10000",
  "reconnect_timeout_ms = 3000",
  "kernel_modules = []",
  "",
].join("\n");

export async function copyTasks(): Promise<Step[]> {
  return readSteps(COPY_FILE);
}

export function includesOf(steps: readonly Step[]): Step[] {
  return steps.filter(
    (step) => step["ansible.builtin.include_tasks"] === COPY_NAME,
  );
}

export function contentTask(steps: readonly Step[]): Step {
  const found = steps.find((step) => moduleOf(step) === "ansible.builtin.copy");
  assert.ok(
    found,
    `${COPY_FILE} needs one ansible.builtin.copy task that writes the copy of the default configuration`,
  );
  return found;
}

export function searchTask(steps: readonly Step[]): Step {
  const found = steps.find((step) =>
    String(argsOf(step)["that"] ?? "").includes("search("),
  );
  assert.ok(
    found,
    `${COPY_FILE} needs one assert that checks the default file for a reconnect_timeout_ms line`,
  );
  return found;
}

function patternOf(text: string, opener: string): string {
  const pattern = new RegExp(`${opener}\\('\\(\\?m\\)([^']*)'`).exec(text)?.[1];
  assert.ok(
    pattern !== undefined,
    `${COPY_FILE} must use ${opener}('(?m)<pattern>' ...) so a spec can read the pattern`,
  );
  return pattern;
}

export function replacePattern(steps: readonly Step[]): string {
  return patternOf(
    String(argsOf(contentTask(steps))["content"]),
    "regex_replace",
  );
}

export function searchPattern(steps: readonly Step[]): string {
  return patternOf(String(argsOf(searchTask(steps))["that"]), "search");
}

export async function applyCopy(
  steps: readonly Step[],
  text: string,
): Promise<string> {
  const defaults = await readDefaults();
  const timeout = defaults["agent_runner_spike_kata_reconnect_timeout_ms"];
  assert.equal(
    typeof timeout,
    "number",
    `${DEFAULTS_FILE} must give agent_runner_spike_kata_reconnect_timeout_ms as a number`,
  );
  const replacement = /regex_replace\('[^']*', '([^']*)' ~/.exec(
    String(argsOf(contentTask(steps))["content"]),
  )?.[1];
  assert.ok(replacement !== undefined, `${COPY_FILE} needs a replacement text`);
  return text.replace(
    new RegExp(replacePattern(steps), "gm"),
    `${replacement}${String(timeout)}`,
  );
}

export async function installIncludes(): Promise<{
  readonly qemu: Step[];
  readonly fast: Step[];
}> {
  return {
    qemu: includesOf(await readSteps(KATA_TASKS_FILE)),
    fast: includesOf(await readSteps(INSTALL_FILE)),
  };
}
