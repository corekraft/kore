import assert from "node:assert/strict";
import { parse, parseAllDocuments } from "yaml";
import {
  ROLE,
  commandOf,
  conditionsOf,
  readDefaults,
  readList,
  readText,
  MAIN_TASKS_FILE,
  type Task as BaseTask,
} from "./vps-agent-runner-spike-kata-support.js";
import { resolveVariables } from "./vps-agent-runner-spike-kata-undo-support.js";

export { ROLE, commandOf, conditionsOf, readDefaults, readList, readText };

export type Task = BaseTask & {
  readonly retries?: number;
  readonly delay?: number;
  readonly until?: string;
  readonly "ansible.builtin.slurp"?: { readonly src?: string };
  readonly "ansible.builtin.copy"?: BaseTask["ansible.builtin.copy"] & {
    readonly src?: string;
  };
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

export const PATCH_NAME = "agent-sandbox-security-patch.json";
export const PATCH_FILE = `${ROLE}/files/${PATCH_NAME}`;
export const PATCH_COPY = `${CACHE_DIR}/${PATCH_NAME}`;
export const NAMESPACES_VARIABLE =
  "agent_runner_spike_agent_sandbox_namespaces";

export const OLD_CLUSTER_RIGHTS = [
  "clusterrole/agent-sandbox-controller",
  "clusterrole/agent-sandbox-controller-extensions",
  "clusterrolebinding/agent-sandbox-controller",
  "clusterrolebinding/agent-sandbox-controller-extensions",
];

export interface PatchOperation {
  readonly op: string;
  readonly path: string;
  readonly value?: unknown;
}

export interface Container {
  readonly name: string;
  readonly image: string;
  readonly args?: string[];
  readonly ports?: unknown[];
  readonly securityContext?: Record<string, unknown>;
}

export interface ControllerDeployment {
  readonly spec: {
    readonly template: {
      readonly spec: {
        readonly securityContext?: Record<string, unknown>;
        readonly containers: Container[];
      };
    };
  };
}

export const DEPLOYMENT_FIXTURE =
  "tools/kore/integration/config/fixtures/agent-sandbox-v1.0.15-deployment.yaml";

export async function readPinnedDeployment(): Promise<ControllerDeployment> {
  return parse(await readText(DEPLOYMENT_FIXTURE)) as ControllerDeployment;
}

export interface EnvEntry {
  readonly name: string;
  readonly value?: string;
}

export interface ContainerPatch {
  readonly name: string;
  readonly env: EnvEntry[];
}

export async function readWatchPatch(): Promise<ContainerPatch> {
  const tasks = await readTasks(INSTALL_FILE);
  const command = commandOf(findByCommand(tasks, "WATCH_NAMESPACE"));
  const body = /-p '(.*)'/s.exec(command)?.[1];
  assert.ok(
    body,
    `the WATCH_NAMESPACE task must pass its patch as -p '<json>'`,
  );
  const namespaces = (await sandboxNamespaces()).join(",");
  const json = body.replace(/\{\{ [^}]*join\(','\) \}\}/, namespaces);
  const patch = JSON.parse(json) as {
    spec: { template: { spec: { containers: ContainerPatch[] } } };
  };
  const [container] = patch.spec.template.spec.containers;
  assert.ok(container, "the WATCH_NAMESPACE patch names no container");
  return container;
}

export function applyContainerPatch<T extends ControllerDeployment>(
  deployment: T,
  patch: ContainerPatch,
): T {
  const copy = structuredClone(deployment);
  const target = copy.spec.template.spec.containers.find(
    (container) => container.name === patch.name,
  ) as (Container & { env?: EnvEntry[] }) | undefined;
  assert.ok(
    target,
    `the Deployment has no container named ${patch.name}; the patch must name the controller container, so that it adds no other container`,
  );
  const env = target.env ?? [];
  for (const entry of patch.env) {
    const at = env.findIndex((item) => item.name === entry.name);
    if (at === -1) {
      env.push(entry);
    } else {
      env[at] = entry;
    }
  }
  target.env = env;
  return copy;
}

export async function readPatch(): Promise<PatchOperation[]> {
  const text = await readText(PATCH_FILE);
  return JSON.parse(text) as PatchOperation[];
}

export function applyJsonPatch<T>(
  document: T,
  operations: readonly PatchOperation[],
): T {
  const copy = structuredClone(document) as Record<string, unknown>;
  for (const operation of operations) {
    assert.ok(
      ["add", "replace", "test"].includes(operation.op),
      `the patch operation ${operation.op} on ${operation.path} must be add, replace or test, so that a second run changes nothing`,
    );
    const keys = operation.path.split("/").slice(1);
    const last = keys.pop() as string;
    let target: unknown = copy;
    for (const key of keys) {
      target = (target as Record<string, unknown>)[key];
    }
    if (operation.op === "test") {
      assert.deepEqual(
        (target as Record<string, unknown>)[last],
        operation.value,
        `the test operation on ${operation.path} fails, and kubectl refuses the whole patch`,
      );
      continue;
    }
    assert.ok(
      target !== undefined,
      `the path ${operation.path} of the patch does not exist in the pinned Deployment`,
    );
    (target as Record<string, unknown>)[last] = structuredClone(
      operation.value,
    );
  }
  return copy as T;
}

export async function sandboxNamespaces(): Promise<string[]> {
  const defaults = await readDefaults();
  const value = defaults[NAMESPACES_VARIABLE];
  assert.ok(
    Array.isArray(value) && value.length > 0,
    `${NAMESPACES_VARIABLE} must default to a list with one namespace, so that the controller never watches the whole cluster`,
  );
  return Promise.all(
    value.map(async (item: string) => (await resolved(item)) as string),
  );
}

export function renderWith(
  text: string,
  defaults: Record<string, unknown>,
  extra: Record<string, string>,
): string {
  return resolveVariables(text, { ...defaults, ...extra });
}

export interface Rule {
  readonly apiGroups: string[];
  readonly resources: string[];
  readonly verbs: string[];
}

export interface RbacObject {
  readonly kind: string;
  readonly metadata: { readonly name: string; readonly namespace?: string };
  readonly rules?: Rule[];
  readonly roleRef?: { readonly kind: string; readonly name: string };
  readonly subjects?: {
    readonly kind: string;
    readonly name: string;
    readonly namespace: string;
  }[];
}

export function rightsTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter(
    (task) =>
      commandOf(task).includes("kubectl apply") &&
      (task["ansible.builtin.command"]?.stdin ?? "").includes(
        "apiVersion: rbac",
      ),
  );
}

export async function readRights(): Promise<RbacObject[]> {
  const defaults = await readDefaults();
  const namespaces = await sandboxNamespaces();
  const found: RbacObject[] = [];
  for (const task of rightsTasks(await readTasks(INSTALL_FILE))) {
    const stdin = task["ansible.builtin.command"]?.stdin ?? "";
    const looped = (task as { loop?: unknown }).loop !== undefined;
    for (const item of looped ? namespaces : [""]) {
      const text = renderWith(stdin, defaults, { item });
      for (const document of parseAllDocuments(text)) {
        found.push(document.toJS() as RbacObject);
      }
    }
  }
  return found;
}
