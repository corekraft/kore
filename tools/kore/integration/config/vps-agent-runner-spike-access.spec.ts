import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse, parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const DEFAULTS_FILE = `${ROLE}/defaults/main.yaml`;
const TASKS_FILE = `${ROLE}/tasks/main.yaml`;
const PLAYBOOK = "infra/hosts/vps/test/render-agent-runner-spike-access.yaml";
const FLAG = "agent_runner_spike_access";
const FLAG_OFF = "not (agent_runner_spike_access | bool)";
const KUBECONFIG = "{{ agent_runner_spike_kubeconfig }}";
const K3S_BINARY = "/usr/local/bin/k3s";
const LINKS = ["/usr/local/bin/kubectl", "/usr/local/bin/crictl", "/usr/local/bin/ctr"];
const NODES_ROLE = "agent-runner-spike-nodes";
const RUNTIME_ROLE = "agent-runner-spike-runtimeclasses";
const ROLE_VARIABLE = /\bagent_runner_spike_(access|snapshot|k3s)\b/;

interface Task {
  readonly name?: string;
  readonly when?: string;
  readonly loop?: unknown;
  readonly register?: string;
  readonly no_log?: boolean;
  readonly [module: string]: unknown;
}

interface Rule {
  readonly apiGroups: string[];
  readonly resources: string[];
  readonly verbs: string[];
}

interface Manifest {
  readonly kind: string;
  readonly metadata: { readonly name: string; readonly namespace?: string; readonly labels?: Record<string, string> };
  readonly roleRef?: { readonly apiGroup: string; readonly kind: string; readonly name: string };
  readonly subjects?: readonly { readonly kind: string; readonly name: string; readonly namespace: string }[];
  readonly rules?: readonly Rule[];
}

async function renderAccess(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "agent-runner-spike-access-"));
  const out = join(dir, "spike-access.yaml");
  try {
    const playbook = join(await findRoot(), PLAYBOOK);
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      playbook,
      "-e",
      `out=${out}`,
    ]);
    return await readFile(out, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function renderedObjects(): Promise<Manifest[]> {
  return parseAllDocuments(await renderAccess()).map(
    (document) => document.toJS() as Manifest,
  );
}

async function readTasks(): Promise<Task[]> {
  const root = await findRoot();
  const tasks: unknown = parse(await readFile(join(root, TASKS_FILE), "utf8"));
  assert.ok(
    Array.isArray(tasks),
    `${TASKS_FILE} must hold a YAML list, with one item per line that starts with a dash`,
  );
  return tasks as Task[];
}

async function readDefaults(): Promise<Record<string, unknown>> {
  const root = await findRoot();
  return parse(await readFile(join(root, DEFAULTS_FILE), "utf8")) as Record<string, unknown>;
}

function moduleArgs(task: Task, module: string): Record<string, unknown> | undefined {
  return task[module] as Record<string, unknown> | undefined;
}

function objectNamed(objects: readonly Manifest[], kind: string, name: string): Manifest {
  const found = objects.find(
    (object) => object.kind === kind && object.metadata.name === name,
  );
  assert.ok(found, `the render needs one ${kind} named ${name}`);
  return found;
}

test("the flag agent_runner_spike_access is false by default", async () => {
  assert.equal((await readDefaults())[FLAG], false);
});

test("the render holds exactly one Namespace, one ServiceAccount, one RoleBinding, two ClusterRoles and two ClusterRoleBindings", async () => {
  const kinds = (await renderedObjects()).map((object) => object.kind).sort();
  assert.deepEqual(
    kinds,
    [
      "ClusterRole",
      "ClusterRole",
      "ClusterRoleBinding",
      "ClusterRoleBinding",
      "Namespace",
      "RoleBinding",
      "ServiceAccount",
    ].sort(),
  );
});

test("the Namespace has the label pod-security.kubernetes.io/enforce set to baseline", async () => {
  const namespace = (await renderedObjects()).find((object) => object.kind === "Namespace");
  assert.ok(namespace, "the render needs one Namespace");
  assert.equal(
    namespace.metadata.labels?.["pod-security.kubernetes.io/enforce"],
    "baseline",
  );
});

test("the RoleBinding is in the spike namespace and binds the ClusterRole admin to the ServiceAccount", async () => {
  const objects = await renderedObjects();
  const namespace = objects.find((object) => object.kind === "Namespace");
  const binding = objects.find((object) => object.kind === "RoleBinding");
  assert.ok(binding, "the render needs one RoleBinding");
  assert.equal(binding.metadata.namespace, namespace?.metadata.name);
  assert.equal(binding.metadata.namespace, (await readDefaults())["agent_runner_spike_namespace"]);
  assert.deepEqual(binding.roleRef, {
    apiGroup: "rbac.authorization.k8s.io",
    kind: "ClusterRole",
    name: "admin",
  });
  assert.deepEqual(binding.subjects, [
    {
      kind: "ServiceAccount",
      name: "spike",
      namespace: binding.metadata.namespace,
    },
  ]);
});

test("the node ClusterRole has only get and list on nodes in the core group and in metrics.k8s.io, the other ClusterRole has only create, get, list and delete on runtimeclasses in node.k8s.io, and no rule holds a star", async () => {
  const objects = await renderedObjects();
  const nodes = objectNamed(objects, "ClusterRole", NODES_ROLE);
  const runtime = objectNamed(objects, "ClusterRole", RUNTIME_ROLE);
  const sorted = (rules: readonly Rule[] | undefined) =>
    (rules ?? []).map((rule) => ({
      apiGroups: [...rule.apiGroups],
      resources: [...rule.resources],
      verbs: [...rule.verbs].sort(),
    }));
  assert.deepEqual(sorted(nodes.rules), [
    { apiGroups: [""], resources: ["nodes"], verbs: ["get", "list"] },
    { apiGroups: ["metrics.k8s.io"], resources: ["nodes"], verbs: ["get", "list"] },
  ]);
  assert.deepEqual(sorted(runtime.rules), [
    {
      apiGroups: ["node.k8s.io"],
      resources: ["runtimeclasses"],
      verbs: ["create", "delete", "get", "list"],
    },
  ]);
  const clusterRoles = JSON.stringify(
    objects.filter((object) => object.kind === "ClusterRole"),
  );
  assert.ok(
    !clusterRoles.includes('"*"'),
    "no ClusterRole rule may hold a star; name each verb and resource that the access needs",
  );
});

test("no object binds the ClusterRole cluster-admin", async () => {
  const rendered = await renderAccess();
  assert.ok(
    !rendered.includes("cluster-admin"),
    "the render may not bind the ClusterRole cluster-admin to any subject",
  );
});

test("the tasks that use the token have no_log true, and the kubeconfig is owned by agent with mode 0600", async () => {
  const tasks = await readTasks();
  const token = tasks.find((task) =>
    String(moduleArgs(task, "ansible.builtin.command")?.cmd ?? "").includes("create token"),
  );
  assert.ok(token, `${TASKS_FILE} needs one task that runs k3s kubectl create token`);
  assert.equal(token.no_log, true);
  const kubeconfig = tasks.find(
    (task) => moduleArgs(task, "ansible.builtin.template")?.dest === KUBECONFIG,
  );
  assert.ok(kubeconfig, `${TASKS_FILE} needs one task that writes ${KUBECONFIG} from a template`);
  const args = moduleArgs(kubeconfig, "ansible.builtin.template");
  assert.equal(args?.owner, "agent");
  assert.equal(args?.group, "agent");
  assert.equal(args?.mode, "0600");
  assert.equal(kubeconfig.no_log, true);
});

test("the link removal covers kubectl, crictl and ctr, removes a path only when it is a link to k3s, and has the guard agent_runner_spike_k3s", async () => {
  const tasks = await readTasks();
  const stat = tasks.find((task) => moduleArgs(task, "ansible.builtin.stat")?.follow === false);
  assert.ok(stat, `${TASKS_FILE} needs one stat task that reads each link with follow: false`);
  assert.deepEqual(stat.loop, LINKS);
  assert.equal(stat.when, "agent_runner_spike_k3s | bool");
  const remove = tasks.find(
    (task) =>
      moduleArgs(task, "ansible.builtin.file")?.state === "absent" &&
      moduleArgs(task, "ansible.builtin.file")?.path === "{{ item.item }}",
  );
  assert.ok(remove, `${TASKS_FILE} needs one task that removes each registered link`);
  assert.equal(remove.loop, `{{ ${stat.register}.results }}`);
  assert.ok(
    remove.when?.startsWith("agent_runner_spike_k3s | bool"),
    `the link removal needs the guard agent_runner_spike_k3s, not ${remove.when}`,
  );
  assert.ok(remove.when?.includes("islnk"), "the link removal must test that the path is a link");
  assert.ok(remove.when?.includes("lnk_source"), "the link removal must test the target of the link");
  assert.ok(remove.when?.includes(K3S_BINARY), "the link removal must test for a target of /usr/local/bin/k3s");
});

test("the removal tasks run only when the flag is off, the delete runs only when /usr/local/bin/k3s exists, and every other task has the guard of one variable of the role", async () => {
  const tasks = await readTasks();
  const kubeconfig = tasks.find(
    (task) => moduleArgs(task, "ansible.builtin.file")?.path === KUBECONFIG,
  );
  assert.ok(kubeconfig, `${TASKS_FILE} needs one task that removes ${KUBECONFIG}`);
  assert.equal(moduleArgs(kubeconfig, "ansible.builtin.file")?.state, "absent");
  assert.equal(kubeconfig.when, FLAG_OFF);
  const binary = tasks.find(
    (task) => moduleArgs(task, "ansible.builtin.stat")?.path === K3S_BINARY,
  );
  assert.ok(binary?.register, `${TASKS_FILE} needs one stat task on ${K3S_BINARY} with a register`);
  assert.equal(binary.when, FLAG_OFF);
  const deleteTask = tasks.find((task) =>
    String(moduleArgs(task, "ansible.builtin.command")?.cmd ?? "").includes("k3s kubectl delete -f"),
  );
  assert.ok(deleteTask, `${TASKS_FILE} needs one task that runs k3s kubectl delete -f`);
  assert.ok(
    deleteTask.when?.startsWith(FLAG_OFF),
    `the delete needs the guard ${FLAG_OFF}, not ${deleteTask.when}`,
  );
  assert.ok(
    deleteTask.when?.includes(`${binary.register}.stat.exists`),
    `the delete runs only when ${K3S_BINARY} exists, so its when needs ${binary.register}.stat.exists`,
  );
  for (const task of tasks) {
    assert.ok(
      typeof task.when === "string" && ROLE_VARIABLE.test(task.when),
      `task "${task.name}" needs the guard of one variable of the role, agent_runner_spike_access, agent_runner_spike_snapshot or agent_runner_spike_k3s`,
    );
  }
});
