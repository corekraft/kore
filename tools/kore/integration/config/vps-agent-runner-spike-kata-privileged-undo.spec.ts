import assert from "node:assert/strict";
import { test } from "vitest";
import {
  BINDING_KIND,
  K3S_EXISTS,
  NAMESPACE_TEMPLATE,
  POLICY_KIND,
  POLICY_TEMPLATE,
  REMOVAL_CONDITIONS,
  UNDO_FILE,
  UNDO_NAME,
  pickObject,
  readObjects,
} from "./vps-agent-runner-spike-kata-privileged-support.js";
import {
  MAIN_TASKS_FILE,
  commandOf,
  conditionsOf,
  indexOfTask,
  readDefaults,
  readList,
} from "./vps-agent-runner-spike-kata-support.js";

async function deletes(): Promise<string[]> {
  return (await readList(UNDO_FILE))
    .map(commandOf)
    .filter((command) => command.startsWith("k3s kubectl delete"));
}

test("the undo is one included file, and every task in it runs only when the removal flag is true, the access flag is off and the privileged flag is off", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === UNDO_NAME,
  );
  assert.ok(
    include,
    `${MAIN_TASKS_FILE} needs one task that runs ansible.builtin.include_tasks on ${UNDO_NAME}`,
  );
  assert.deepEqual(conditionsOf(include), REMOVAL_CONDITIONS);
  const tasks = await readList(UNDO_FILE);
  assert.ok(tasks.length > 0, `${UNDO_FILE} holds no task`);
  const defaults = await readDefaults();
  for (const task of tasks) {
    for (const condition of REMOVAL_CONDITIONS) {
      assert.ok(
        conditionsOf(task).includes(condition),
        `task "${task.name}" needs the condition ${condition}`,
      );
    }
  }
  assert.equal(
    defaults["agent_runner_spike_access_remove"],
    false,
    "a run with the defaults must run no undo task, because every task needs agent_runner_spike_access_remove",
  );
});

test("the undo deletes the egress policy first, then the namespace, then the binding, then the policy, each by name and with --ignore-not-found", async () => {
  const defaults = await readDefaults();
  const policyName = String(
    defaults["agent_runner_spike_kata_privileged_policy"],
  );
  const objects = await readObjects(POLICY_TEMPLATE);
  const policy = pickObject(objects, POLICY_KIND, POLICY_TEMPLATE);
  const binding = pickObject(objects, BINDING_KIND, POLICY_TEMPLATE);
  const namespace = pickObject(
    await readObjects(NAMESPACE_TEMPLATE),
    "Namespace",
    NAMESPACE_TEMPLATE,
  );
  assert.equal(policy.metadata.name, policyName);
  assert.deepEqual(await deletes(), [
    `k3s kubectl delete networkpolicy {{ agent_runner_spike_kata_privileged_egress_policy }} --namespace {{ agent_runner_spike_kata_privileged_namespace }} --ignore-not-found`,
    `k3s kubectl delete namespace {{ agent_runner_spike_kata_privileged_namespace }} --ignore-not-found`,
    `k3s kubectl delete validatingadmissionpolicybinding {{ agent_runner_spike_kata_privileged_policy }} --ignore-not-found`,
    `k3s kubectl delete validatingadmissionpolicy {{ agent_runner_spike_kata_privileged_policy }} --ignore-not-found`,
  ]);
  assert.equal(
    namespace.metadata.name,
    defaults["agent_runner_spike_kata_privileged_namespace"],
  );
  assert.equal(binding.metadata.name, policyName);
});

test("the undo reads the k3s binary first, and every kubectl task runs only when the binary exists", async () => {
  const tasks = await readList(UNDO_FILE);
  const check = tasks.find(
    (task) => task["ansible.builtin.stat"]?.path === "/usr/local/bin/k3s",
  );
  assert.ok(check, `${UNDO_FILE} needs a stat of /usr/local/bin/k3s`);
  assert.equal(check.register, "spike_kata_privileged_k3s_binary");
  const kubectl = tasks.filter((task) =>
    commandOf(task).startsWith("k3s kubectl"),
  );
  assert.equal(kubectl.length, 4);
  for (const task of kubectl) {
    assert.ok(
      conditionsOf(task).includes(K3S_EXISTS),
      `task "${task.name}" needs the condition ${K3S_EXISTS}`,
    );
    assert.ok(indexOfTask(tasks, check) < indexOfTask(tasks, task));
  }
});

test("the undo deletes nothing but the objects that the apply creates", async () => {
  const text = (await deletes()).join("\n");
  assert.ok(
    !/\b(clusterrole|runtimeclass|serviceaccount|daemonset)\b/i.test(text),
  );
  assert.ok(
    !text.includes(" -f "),
    "no delete reads a file, so none can delete more than it names",
  );
});
