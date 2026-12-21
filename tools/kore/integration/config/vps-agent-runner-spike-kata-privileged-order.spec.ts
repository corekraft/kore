import assert from "node:assert/strict";
import { test } from "vitest";
import {
  APPLY_FILE,
  findCommand,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import {
  MAIN_TASKS_FILE,
  commandOf,
  indexOfTask,
  readList,
} from "./vps-agent-runner-spike-kata-support.js";

test("the role applies the policy, then reads that the policy and the binding are served, and only then applies the namespace", async () => {
  const tasks = await readList(APPLY_FILE);
  const policyApply = findCommand(
    tasks,
    "k3s kubectl apply -f -",
    "kata-privileged-policy.yaml.j2",
  );
  const namespaceApply = findCommand(
    tasks,
    "k3s kubectl apply -f -",
    "kata-privileged-namespace.yaml.j2",
  );
  const served = findCommand(
    tasks,
    "k3s kubectl get validatingadmissionpolicy",
  );
  const text = commandOf(served);
  assert.ok(text.includes("{{ agent_runner_spike_kata_privileged_policy }}"));
  assert.ok(text.includes("validatingadmissionpolicybinding"));
  assert.ok(
    !/\b(apply|create|delete|patch|replace)\b/.test(text),
    "the served check only reads",
  );
  assert.equal(served.check_mode, false);
  assert.equal(served.changed_when, false);
  assert.equal(
    served.failed_when,
    false,
    "the failure belongs to the assert after the read, which says what to do",
  );
  assert.ok(served.register, "the served check needs a register name");
  assert.ok(indexOfTask(tasks, policyApply) < indexOfTask(tasks, served));
  assert.ok(indexOfTask(tasks, served) < indexOfTask(tasks, namespaceApply));
  const applies = tasks.filter((task) =>
    commandOf(task).startsWith("k3s kubectl apply"),
  );
  assert.equal(
    applies.length,
    3,
    "the file applies exactly the policy, the namespace and the egress policy",
  );
});

test("an absent policy or binding stops the play before the namespace with a message that says what to do, and a check-mode run on a fresh cluster goes on", async () => {
  const tasks = await readList(APPLY_FILE);
  const served = findCommand(
    tasks,
    "k3s kubectl get validatingadmissionpolicy",
  );
  const namespaceDiff = findCommand(
    tasks,
    "k3s kubectl diff -f -",
    "kata-privileged-namespace.yaml.j2",
  );
  const check = tasks.find((task) =>
    JSON.stringify(task["ansible.builtin.assert"] ?? {}).includes(
      `${served.register}.rc`,
    ),
  );
  assert.ok(
    check,
    `${APPLY_FILE} needs an assert on ${served.register}.rc that stops the play when the policy or the binding is not served`,
  );
  const that = JSON.stringify(check["ansible.builtin.assert"]?.that);
  assert.ok(
    that.includes("ansible_check_mode"),
    "in a check-mode run the policy apply is skipped, so the assert must pass there on a fresh cluster",
  );
  const message = check["ansible.builtin.assert"]?.fail_msg ?? "";
  assert.ok(
    message.includes("{{ agent_runner_spike_kata_privileged_policy }}"),
  );
  assert.ok(message.includes("namespace") && message.length > 60);
  assert.ok(indexOfTask(tasks, served) < indexOfTask(tasks, check));
  assert.ok(indexOfTask(tasks, check) < indexOfTask(tasks, namespaceDiff));
});

test("a check-mode run shows the diff of the policy before it and the diff of the namespace after the served check, and no task hides the namespace", async () => {
  const tasks = await readList(APPLY_FILE);
  const policyDiff = findCommand(
    tasks,
    "k3s kubectl diff -f -",
    "kata-privileged-policy.yaml.j2",
  );
  const namespaceDiff = findCommand(
    tasks,
    "k3s kubectl diff -f -",
    "kata-privileged-namespace.yaml.j2",
  );
  const policyApply = findCommand(
    tasks,
    "k3s kubectl apply -f -",
    "kata-privileged-policy.yaml.j2",
  );
  const served = findCommand(
    tasks,
    "k3s kubectl get validatingadmissionpolicy",
  );
  const namespaceApply = findCommand(
    tasks,
    "k3s kubectl apply -f -",
    "kata-privileged-namespace.yaml.j2",
  );
  assert.ok(indexOfTask(tasks, policyDiff) < indexOfTask(tasks, policyApply));
  assert.ok(indexOfTask(tasks, served) < indexOfTask(tasks, namespaceDiff));
  assert.ok(
    indexOfTask(tasks, namespaceDiff) < indexOfTask(tasks, namespaceApply),
  );
  assert.equal(policyDiff.check_mode, false);
  assert.equal(policyDiff.changed_when, `${policyDiff.register}.rc == 1`);
  assert.equal(
    policyDiff.failed_when,
    `${policyDiff.register}.rc not in [0, 1]`,
  );
  assert.equal(namespaceDiff.check_mode, false);
  assert.equal(
    namespaceDiff.failed_when,
    false,
    "kubectl diff exits above 1 for a RoleBinding in a namespace that does not exist yet, so the diff of the namespace must not fail a run on a fresh cluster",
  );
  assert.equal(namespaceDiff.changed_when, `${namespaceDiff.register}.rc != 0`);
  for (const task of [namespaceDiff, namespaceApply]) {
    assert.ok(
      !JSON.stringify(task).includes("ansible_check_mode"),
      `task "${task.name}" must not name ansible_check_mode, so a check-mode run shows the namespace`,
    );
  }
});

test("no other task in the role applies the namespace template", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  assert.ok(
    !JSON.stringify(main).includes("kata-privileged-namespace.yaml.j2"),
    `${MAIN_TASKS_FILE} must not apply the namespace; only ${APPLY_FILE} does, after the served check`,
  );
});
