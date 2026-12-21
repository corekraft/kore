import assert from "node:assert/strict";
import {
  ROLE,
  commandOf,
  conditionsOf,
  readDefaults,
  readList,
  MAIN_TASKS_FILE,
  type Task as BaseTask,
} from "./vps-agent-runner-spike-kata-support.js";
import { resolveVariables } from "./vps-agent-runner-spike-kata-undo-support.js";

export { ROLE, commandOf, conditionsOf, readDefaults, readList };

export type Task = BaseTask & {
  readonly retries?: number;
  readonly delay?: number;
  readonly until?: string;
  readonly "ansible.builtin.slurp"?: { readonly src?: string };
};

export const INSTALL_NAME = "agent-sandbox.yaml";
export const INSTALL_FILE = `${ROLE}/tasks/${INSTALL_NAME}`;
export const UNDO_NAME = "agent-sandbox-undo.yaml";
export const UNDO_FILE = `${ROLE}/tasks/${UNDO_NAME}`;
export const INSTALL_FLAG = "agent_runner_spike_agent_sandbox";
export const REMOVE_FLAG = "agent_runner_spike_agent_sandbox_remove";
export const INSTALL_GUARD = `${INSTALL_FLAG} | bool`;
export const REMOVE_GUARDS = [
  `${REMOVE_FLAG} | bool`,
  `not (${INSTALL_FLAG} | bool)`,
];
export const URL =
  "https://github.com/kubernetes-sigs/agent-sandbox/releases/download/v1.0.15/sandbox-with-extensions.yaml";
export const SHA256 =
  "96f2fdcbb84597aebf74dfeff190cb14e1c73ac249f52f01e13d64e99c7ca360";
export const IMAGE =
  "registry.k8s.io/agent-sandbox/agent-sandbox-controller:v1.0.15";
export const DIGEST =
  "sha256:31481ec7aaa0f41dfa051be08dd1229c33b2e81eb2c5cc6229ede91bd1f3a6f0";
export const IMAGE_BY_DIGEST =
  "registry.k8s.io/agent-sandbox/agent-sandbox-controller@" + DIGEST;
export const CACHE_DIR = "/var/cache/kore/agent-sandbox";
export const MANIFEST = `${CACHE_DIR}/sandbox-with-extensions.yaml`;
export const PINNED_COPY = `${CACHE_DIR}/sandbox-with-extensions-pinned.yaml`;
export const NAMESPACE = "agent-sandbox-system";
export const DEPLOYMENT = "agent-sandbox-controller";
export const KINDS = ["sandboxes", "sandboxclaims", "sandboxwarmpools"];

export async function resolved(
  value: string | undefined,
): Promise<string | undefined> {
  return value === undefined
    ? undefined
    : resolveVariables(value, await readDefaults());
}

export function whole(value: unknown): string {
  return JSON.stringify(value);
}

export function findByCommand(tasks: readonly Task[], fragment: string): Task {
  const found = tasks.find((task) => commandOf(task).includes(fragment));
  if (found === undefined) {
    throw new Error(
      `A task that runs a command with "${fragment}" is missing. Add it to the file of the install or of the undo.`,
    );
  }
  return found;
}

export async function readTasks(file: string): Promise<Task[]> {
  return (await readList(file)) as Task[];
}

export function assertInOrder(
  tasks: readonly Task[],
  ordered: readonly (Task | undefined)[],
): void {
  const places = ordered.map((task) => tasks.indexOf(task as Task));
  assert.deepEqual(
    places,
    [...places].sort((a, b) => a - b),
    "the tasks must run in the order that the test lists them",
  );
  assert.ok(!places.includes(-1), "each listed task must be in the file");
}

export async function assertUndoIsOneGuardedFile(): Promise<void> {
  const main = await readTasks(MAIN_TASKS_FILE);
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === UNDO_NAME,
  );
  assert.ok(
    include,
    `${MAIN_TASKS_FILE} needs one task that runs ansible.builtin.include_tasks on ${UNDO_NAME}`,
  );
  assert.deepEqual(conditionsOf(include), REMOVE_GUARDS);
  for (const task of await readTasks(UNDO_FILE)) {
    for (const guard of REMOVE_GUARDS) {
      assert.ok(
        conditionsOf(task).includes(guard),
        `task "${task.name}" needs the condition ${guard}, so a run without the removal never reaches it`,
      );
    }
  }
}
