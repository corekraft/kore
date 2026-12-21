import assert from "node:assert/strict";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  INSTALL_FILE,
  INSTALL_GUARD,
  REMOVE_GUARDS,
  UNDO_FILE,
  assertInOrder,
  commandOf,
  conditionsOf,
  findByCommand,
  readDefaults,
  readTasks,
  type Task,
} from "./vps-agent-runner-spike-agent-sandbox-support.js";
import {
  ROLE,
  readText,
  renderTemplate,
  turnedOffByDefaults,
} from "./vps-agent-runner-spike-kata-support.js";

const TEMPLATE_NAME = "agent-sandbox-rbac.yaml.j2";
const TEMPLATE_FILE = `${ROLE}/templates/${TEMPLATE_NAME}`;
const OBJECT_NAME = "agent-runner-spike-agent-sandbox";
const VERBS = ["get", "list", "watch", "create", "patch", "delete"];
const LOOKUP = `lookup('ansible.builtin.template', '${TEMPLATE_NAME}')`;

interface Rule {
  readonly apiGroups: string[];
  readonly resources: string[];
  readonly verbs: string[];
}

interface Manifest {
  readonly apiVersion?: string;
  readonly kind: string;
  readonly metadata: { readonly name: string; readonly namespace?: string };
  readonly roleRef?: {
    readonly apiGroup: string;
    readonly kind: string;
    readonly name: string;
  };
  readonly subjects?: readonly {
    readonly kind: string;
    readonly name: string;
    readonly namespace: string;
  }[];
  readonly rules?: readonly Rule[];
}

async function objects(): Promise<Manifest[]> {
  return parseAllDocuments(await renderTemplate(TEMPLATE_FILE)).map(
    (document) => document.toJS() as Manifest,
  );
}

async function objectOfKind(kind: string): Promise<Manifest> {
  const found = (await objects()).filter((object) => object.kind === kind);
  assert.equal(
    found.length,
    1,
    `${TEMPLATE_FILE} needs exactly one ${kind}, and holds ${found.length}`,
  );
  return found[0] as Manifest;
}

function tasksThatRun(tasks: readonly Task[], text: string): Task[] {
  return tasks.filter((task) => JSON.stringify(task).includes(text));
}

function applyTask(tasks: readonly Task[]): Task {
  const found = tasksThatRun(tasks, TEMPLATE_NAME).filter((task) =>
    commandOf(task).includes("apply"),
  );
  assert.equal(
    found.length,
    1,
    `${INSTALL_FILE} needs exactly one task that applies ${TEMPLATE_NAME} with k3s kubectl apply`,
  );
  return found[0] as Task;
}

test("the Role grants exactly the six verbs on the four Agent Sandbox resources, and nothing on status, finalizers, other groups or other verbs", async () => {
  const role = await objectOfKind("Role");
  assert.equal(role.apiVersion, "rbac.authorization.k8s.io/v1");
  assert.equal(role.metadata.name, OBJECT_NAME);
  assert.deepEqual(role.rules, [
    {
      apiGroups: ["agents.x-k8s.io"],
      resources: ["sandboxes"],
      verbs: VERBS,
    },
    {
      apiGroups: ["extensions.agents.x-k8s.io"],
      resources: ["sandboxclaims", "sandboxtemplates", "sandboxwarmpools"],
      verbs: VERBS,
    },
  ]);
  const text = JSON.stringify(role.rules);
  for (const forbidden of [
    "*",
    "status",
    "finalizers",
    "update",
    "deletecollection",
  ]) {
    assert.ok(
      !text.includes(forbidden),
      `the Role must not hold "${forbidden}". Remove it from ${TEMPLATE_FILE}.`,
    );
  }
});

test("the Role and the RoleBinding live only in the namespace of the spike, taken from agent_runner_spike_namespace", async () => {
  const defaults = await readDefaults();
  for (const object of await objects()) {
    assert.equal(
      object.metadata.namespace,
      defaults["agent_runner_spike_namespace"],
      `${object.kind} ${object.metadata.name} must live in agent_runner_spike_namespace`,
    );
  }
  const source = await readText(TEMPLATE_FILE);
  const namespaces = [...source.matchAll(/^\s*namespace: (.*)$/gm)].map(
    (match) => match[1],
  );
  assert.ok(namespaces.length > 0, `${TEMPLATE_FILE} names no namespace`);
  for (const value of namespaces) {
    assert.equal(
      value,
      "{{ agent_runner_spike_namespace }}",
      `${TEMPLATE_FILE} must write the namespace as {{ agent_runner_spike_namespace }}, not as the literal ${value}`,
    );
  }
});

test("the RoleBinding binds the Role of the same name to the service account spike and to no other subject", async () => {
  const binding = await objectOfKind("RoleBinding");
  const defaults = await readDefaults();
  assert.equal(binding.metadata.name, OBJECT_NAME);
  assert.deepEqual(binding.roleRef, {
    apiGroup: "rbac.authorization.k8s.io",
    kind: "Role",
    name: OBJECT_NAME,
  });
  assert.deepEqual(binding.subjects, [
    {
      kind: "ServiceAccount",
      name: "spike",
      namespace: defaults["agent_runner_spike_namespace"],
    },
  ]);
});

test("the template holds one Role and one RoleBinding and no ClusterRole, no ClusterRoleBinding and no other object", async () => {
  const kinds = (await objects()).map((object) => object.kind).sort();
  assert.deepEqual(kinds, ["Role", "RoleBinding"]);
  const source = await readText(TEMPLATE_FILE);
  assert.ok(
    !/ClusterRole/.test(source),
    `${TEMPLATE_FILE} must hold no ClusterRole and no ClusterRoleBinding. The spike gets rights in its namespace only.`,
  );
});

test("the apply runs only when agent_runner_spike_agent_sandbox is true, after the controller wait, and it is not a check-mode run of the apply", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const apply = applyTask(tasks);
  const wait = findByCommand(tasks, "wait --for=condition=Available");
  const defaults = await readDefaults();
  assert.ok(
    conditionsOf(apply).includes(INSTALL_GUARD),
    `task "${apply.name}" needs the condition ${INSTALL_GUARD}`,
  );
  assert.ok(
    conditionsOf(apply).some((item) => turnedOffByDefaults(item, defaults)),
    `task "${apply.name}" can run with the defaults; give it the condition ${INSTALL_GUARD}`,
  );
  assert.ok(
    JSON.stringify(apply).includes(LOOKUP),
    `task "${apply.name}" must read its objects with ${LOOKUP}`,
  );
  assert.equal(
    apply.check_mode,
    undefined,
    `task "${apply.name}" must not set check_mode, so a check-mode run applies nothing`,
  );
  assertInOrder(tasks, [wait, apply]);
});

test("a check-mode run reads a diff of the Role and the RoleBinding before the apply, and the diff changes nothing", async () => {
  const tasks = await readTasks(INSTALL_FILE);
  const apply = applyTask(tasks);
  const diffs = tasksThatRun(tasks, TEMPLATE_NAME).filter((task) =>
    commandOf(task).includes("kubectl diff"),
  );
  assert.equal(
    diffs.length,
    1,
    `${INSTALL_FILE} needs exactly one task that runs k3s kubectl diff on ${TEMPLATE_NAME}`,
  );
  const diff = diffs[0] as Task;
  assert.equal(
    diff.check_mode,
    false,
    `task "${diff.name}" needs check_mode: false`,
  );
  assert.ok(
    conditionsOf(diff).includes(INSTALL_GUARD),
    `task "${diff.name}" needs the condition ${INSTALL_GUARD}`,
  );
  assert.ok(
    JSON.stringify(diff).includes("rc == 1") &&
      JSON.stringify(diff).includes("not found"),
    `task "${diff.name}" must treat rc 1 as a difference, not a failure, and must tolerate the missing namespace of a fresh cluster`,
  );
  assertInOrder(tasks, [diff, apply]);
});

test("the install and the undo notify no handler, so the apply never restarts k3s", async () => {
  for (const file of [INSTALL_FILE, UNDO_FILE]) {
    for (const task of await readTasks(file)) {
      assert.equal(
        task.notify,
        undefined,
        `task "${task.name}" in ${file} must not notify a handler. The rights change needs no k3s restart.`,
      );
    }
  }
});

test("the undo deletes the Role and the RoleBinding of the template, and only when the removal flag is true, the install flag is false and k3s exists", async () => {
  const tasks = await readTasks(UNDO_FILE);
  const removals = tasksThatRun(tasks, TEMPLATE_NAME);
  assert.equal(
    removals.length,
    1,
    `${UNDO_FILE} needs exactly one task that deletes the objects of ${TEMPLATE_NAME}`,
  );
  const removal = removals[0] as Task;
  assert.ok(
    commandOf(removal).includes("kubectl delete -f -") &&
      commandOf(removal).includes("--ignore-not-found"),
    `task "${removal.name}" must run k3s kubectl delete -f - --ignore-not-found, so a second run changes nothing`,
  );
  for (const guard of REMOVE_GUARDS) {
    assert.ok(
      conditionsOf(removal).includes(guard),
      `task "${removal.name}" needs the condition ${guard}`,
    );
  }
  assert.ok(
    JSON.stringify(conditionsOf(removal)).includes("stat.exists"),
    `task "${removal.name}" needs a condition on the stat of /usr/local/bin/k3s, so a host with no k3s fails on no command`,
  );
  assert.ok(
    JSON.stringify(removal).includes(LOOKUP),
    `task "${removal.name}" must read its objects with ${LOOKUP}`,
  );
  assert.ok(
    !/--all|clusterrole|namespace/i.test(commandOf(removal)),
    `task "${removal.name}" must delete the two objects of the template, never a namespace, a ClusterRole or all objects`,
  );
});
