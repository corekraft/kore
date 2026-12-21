import assert from "node:assert/strict";
import { parseAllDocuments } from "yaml";
import { test } from "vitest";
import {
  APPLY_FILE,
  EGRESS_NAME,
  EGRESS_TEMPLATE,
  EGRESS_VARIABLE,
  K3S_EXISTS,
  PRIV_GUARD,
  REMOVAL_CONDITIONS,
  UNDO_FILE,
  findCommand,
  renderWith,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import {
  MAIN_TASKS_FILE,
  commandOf,
  conditionsOf,
  indexOfTask,
  readDefaults,
  readList,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

const NAMESPACE_VARIABLE = "agent_runner_spike_kata_privileged_namespace";
const PRIVATE_RANGES = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "169.254.0.0/16",
  "100.64.0.0/10",
];

interface Peer {
  readonly namespaceSelector?: { matchLabels?: Record<string, string> };
  readonly podSelector?: { matchLabels?: Record<string, string> };
  readonly ipBlock?: { cidr?: string; except?: string[] };
}

interface EgressRule {
  readonly to?: Peer[];
  readonly ports?: { protocol?: string; port?: number }[];
}

interface NetworkPolicy {
  readonly apiVersion: string;
  readonly kind: string;
  readonly metadata: { name?: string; namespace?: string };
  readonly spec: {
    podSelector?: unknown;
    policyTypes?: string[];
    ingress?: unknown[];
    egress?: EgressRule[];
  };
}

async function renderedText(
  overrides: Record<string, unknown> = {},
): Promise<string> {
  return renderWith(EGRESS_TEMPLATE, overrides);
}

async function policy(
  overrides: Record<string, unknown> = {},
): Promise<NetworkPolicy> {
  const documents = parseAllDocuments(await renderedText(overrides));
  assert.equal(
    documents.length,
    1,
    `${EGRESS_TEMPLATE} must hold exactly one Kubernetes object, the NetworkPolicy`,
  );
  return documents[0]?.toJS() as NetworkPolicy;
}

async function egressRules(): Promise<EgressRule[]> {
  return (await policy()).spec.egress ?? [];
}

function startsPod(task: Task): boolean {
  const text = JSON.stringify(task);
  return (
    /k3s kubectl (run|create)\b/.test(commandOf(task)) ||
    /kind: (Pod|Job|CronJob|Deployment|StatefulSet|DaemonSet|ReplicaSet|Sandbox)\b/.test(
      text,
    )
  );
}

test("the role names the egress policy in a variable and the template takes its name and namespace from the role variables", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[EGRESS_VARIABLE], "agent-runner-spike-priv-egress");
  const object = await policy();
  assert.equal(object.apiVersion, "networking.k8s.io/v1");
  assert.equal(object.kind, "NetworkPolicy");
  assert.equal(object.metadata.name, defaults[EGRESS_VARIABLE]);
  assert.equal(object.metadata.namespace, defaults[NAMESPACE_VARIABLE]);
  const renamed = await policy({
    [EGRESS_VARIABLE]: "other-egress",
    [NAMESPACE_VARIABLE]: "other-namespace",
  });
  assert.equal(renamed.metadata.name, "other-egress");
  assert.equal(
    renamed.metadata.namespace,
    "other-namespace",
    "a hard-coded name or namespace would leave the policy outside the namespace of the role",
  );
});

test("the policy selects every pod of the namespace and closes ingress, so no pod accepts a connection", async () => {
  const { spec } = await policy();
  assert.deepEqual(spec.podSelector, {});
  assert.deepEqual([...(spec.policyTypes ?? [])].sort(), ["Egress", "Ingress"]);
  assert.deepEqual(
    spec.ingress,
    [],
    "an ingress list with a rule would open a way into the guest, and an absent list leaves the intent unclear",
  );
});

test("the policy holds exactly two egress rules, and the first reaches only the cluster DNS on port 53", async () => {
  const rules = await egressRules();
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0], {
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": "kube-system" },
        },
        podSelector: { matchLabels: { "k8s-app": "kube-dns" } },
      },
    ],
    ports: [
      { protocol: "UDP", port: 53 },
      { protocol: "TCP", port: 53 },
    ],
  });
});

test("the second egress rule allows the internet and excepts, in this order, the five private ranges that hold the node and the API", async () => {
  const rule = (await egressRules())[1];
  assert.deepEqual(rule, {
    to: [{ ipBlock: { cidr: "0.0.0.0/0", except: PRIVATE_RANGES } }],
  });
  assert.ok(
    !("ports" in (rule ?? {})),
    "the internet rule names no port, because a guest reaches any public port",
  );
});

test("the policy has no rule for the model proxy, the node, the API port or an address of the private ranges", async () => {
  const text = await renderedText();
  for (const forbidden of ["10.242.0.1", "18080", "6443", "10.0.0.1"]) {
    assert.ok(
      !text.includes(forbidden),
      `the policy must not name ${forbidden}; a guest in this namespace needs no way to the node, the API or the proxy`,
    );
  }
  const blocks = (await egressRules()).flatMap((rule) => rule.to ?? []);
  const allowed = blocks.filter((peer) => peer.ipBlock !== undefined);
  assert.equal(allowed.length, 1);
  assert.equal(allowed[0]?.ipBlock?.cidr, "0.0.0.0/0");
});

test("the diff and the apply of the policy sit right after the apply of the namespace, behind the flag, and notify no handler", async () => {
  const tasks = await readList(APPLY_FILE);
  const namespaceApply = findCommand(
    tasks,
    "k3s kubectl apply -f -",
    "kata-privileged-namespace.yaml.j2",
  );
  const diff = findCommand(tasks, "k3s kubectl diff -f -", EGRESS_NAME);
  const apply = findCommand(tasks, "k3s kubectl apply -f -", EGRESS_NAME);
  assert.equal(
    indexOfTask(tasks, diff),
    indexOfTask(tasks, namespaceApply) + 1,
  );
  assert.equal(indexOfTask(tasks, apply), indexOfTask(tasks, diff) + 1);
  for (const task of [diff, apply]) {
    assert.ok(
      conditionsOf(task).includes(PRIV_GUARD),
      `task "${task.name}" needs the condition ${PRIV_GUARD}`,
    );
    assert.ok(
      !("notify" in task),
      `task "${task.name}" must notify no handler, because the policy needs no restart`,
    );
  }
});

test("the diff of the policy changes nothing, shows a change in a check-mode run, and does not fail a run on a cluster without the namespace", async () => {
  const tasks = await readList(APPLY_FILE);
  const diff = findCommand(tasks, "k3s kubectl diff -f -", EGRESS_NAME);
  const apply = findCommand(tasks, "k3s kubectl apply -f -", EGRESS_NAME);
  assert.equal(diff.check_mode, false);
  assert.equal(diff.changed_when, `${diff.register}.rc != 0`);
  assert.equal(
    diff.failed_when,
    false,
    "kubectl diff exits above 1 for a policy in a namespace that does not exist yet, so a check-mode run on a fresh cluster would stop here",
  );
  assert.ok(diff.register);
  assert.equal(
    apply.changed_when,
    `'unchanged' not in ${apply.register}.stdout`,
    "a second apply of the same object must report no change",
  );
  assert.ok(!JSON.stringify([diff, apply]).includes("ansible_check_mode"));
});

test("the policy is in place before any task that can start a pod in the namespace", async () => {
  const tasks = await readList(APPLY_FILE);
  const apply = findCommand(tasks, "k3s kubectl apply -f -", EGRESS_NAME);
  tasks
    .filter(startsPod)
    .forEach((task) =>
      assert.ok(
        indexOfTask(tasks, apply) < indexOfTask(tasks, task),
        `task "${task.name}" can start a pod, and it must come after the apply of the egress policy`,
      ),
    );
  const main = await readList(MAIN_TASKS_FILE);
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === "kata-privileged.yaml",
  );
  assert.ok(include, `${MAIN_TASKS_FILE} must include kata-privileged.yaml`);
  main
    .filter(
      (task) =>
        startsPod(task) && JSON.stringify(task).includes(NAMESPACE_VARIABLE),
    )
    .forEach((task) =>
      assert.ok(
        indexOfTask(main, include) < indexOfTask(main, task),
        `task "${task.name}" can start a pod in the privileged namespace, and it must come after the include of kata-privileged.yaml`,
      ),
    );
});

test("no task outside the privileged tasks applies the egress policy", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  assert.ok(!JSON.stringify(main).includes(EGRESS_NAME));
});

test("the undo deletes the policy by name in the namespace, with --ignore-not-found, before it deletes the namespace", async () => {
  const tasks = await readList(UNDO_FILE);
  const namespaceDelete = findCommand(tasks, "k3s kubectl delete namespace");
  const policyDelete = findCommand(tasks, "k3s kubectl delete networkpolicy");
  assert.equal(
    commandOf(policyDelete),
    `k3s kubectl delete networkpolicy {{ ${EGRESS_VARIABLE} }} --namespace {{ ${NAMESPACE_VARIABLE} }} --ignore-not-found`,
  );
  assert.ok(
    indexOfTask(tasks, policyDelete) < indexOfTask(tasks, namespaceDelete),
  );
  assert.ok(!commandOf(policyDelete).includes(" -f "));
  assert.equal(
    policyDelete.changed_when,
    `'deleted' in ${policyDelete.register}.stdout`,
  );
});

test("the undo task of the policy runs only under the removal conditions and only when the k3s binary exists", async () => {
  const tasks = await readList(UNDO_FILE);
  const policyDelete = findCommand(tasks, "k3s kubectl delete networkpolicy");
  for (const condition of [...REMOVAL_CONDITIONS, K3S_EXISTS]) {
    assert.ok(
      conditionsOf(policyDelete).includes(condition),
      `task "${policyDelete.name}" needs the condition ${condition}`,
    );
  }
  assert.ok(!("notify" in policyDelete));
});
