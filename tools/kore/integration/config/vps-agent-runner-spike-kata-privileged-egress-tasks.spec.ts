import assert from "node:assert/strict";
import { test } from "vitest";
import {
  APPLY_FILE,
  EGRESS_NAME,
  EGRESS_VARIABLE,
  K3S_EXISTS,
  PRIV_GUARD,
  REMOVAL_CONDITIONS,
  UNDO_FILE,
  findCommand,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import {
  MAIN_TASKS_FILE,
  commandOf,
  conditionsOf,
  indexOfTask,
  readList,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";

const NAMESPACE_VARIABLE = "agent_runner_spike_kata_privileged_namespace";

function startsPod(task: Task): boolean {
  const text = JSON.stringify(task);
  return (
    /k3s kubectl (run|create)\b/.test(commandOf(task)) ||
    /kind: (Pod|Job|CronJob|Deployment|StatefulSet|DaemonSet|ReplicaSet|Sandbox)\b/.test(
      text,
    )
  );
}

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
