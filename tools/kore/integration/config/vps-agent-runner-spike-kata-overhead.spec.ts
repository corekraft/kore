import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import {
  KATA_GUARD,
  HANDLER_NAME,
  RUNTIMECLASS_TEMPLATE,
  conditionsOf,
  readDefaults,
  renderTemplate,
  indexOfTask,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  OVERHEAD_CPU,
  OVERHEAD_MEMORY,
  readOverheadTasks,
} from "./vps-agent-runner-spike-kata-overhead-support.js";

test("the defaults pin the overhead of the Kata RuntimeClass at 100m of cpu and 200Mi of memory, and the template renders them", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults["agent_runner_spike_kata_overhead_cpu"], OVERHEAD_CPU);
  assert.equal(
    defaults["agent_runner_spike_kata_overhead_memory"],
    OVERHEAD_MEMORY,
  );
  const rendered = parse(
    await renderTemplate(RUNTIMECLASS_TEMPLATE),
  ) as unknown;
  assert.deepEqual(rendered, {
    apiVersion: "node.k8s.io/v1",
    kind: "RuntimeClass",
    metadata: { name: HANDLER_NAME },
    handler: HANDLER_NAME,
    overhead: { podFixed: { memory: OVERHEAD_MEMORY, cpu: OVERHEAD_CPU } },
  });
});

test("the role reads the live overhead, checks the pods, deletes the RuntimeClass, then shows the diff and applies, in that order", async () => {
  const { tasks, read, pods, refuse, remove, diff, apply } =
    await readOverheadTasks();
  const order = [read, pods, refuse, remove, diff, apply].map((task) =>
    indexOfTask(tasks, task),
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "the read of the live overhead, the pod check, the assert, the delete, the diff and the apply must follow in this order",
  );
});

test("the read of the live overhead is read-only, runs in check mode and takes an absent RuntimeClass as no overhead", async () => {
  const { read } = await readOverheadTasks();
  assert.equal(read.check_mode, false);
  assert.equal(read.changed_when, false);
  const command = read["ansible.builtin.command"]?.cmd ?? "";
  assert.ok(
    command.includes("--ignore-not-found"),
    "an absent RuntimeClass is not an error, so the read needs --ignore-not-found",
  );
  assert.ok(command.includes("jsonpath"));
  assert.ok(command.includes(".overhead.podFixed.cpu"));
  assert.ok(command.includes(".overhead.podFixed.memory"));
});

test("the pod list is read-only, covers all namespaces and runs only when the live overhead differs", async () => {
  const { pods } = await readOverheadTasks();
  assert.equal(pods.check_mode, false);
  assert.equal(pods.changed_when, false);
  const command = pods["ansible.builtin.command"]?.cmd ?? "";
  assert.ok(
    command.includes("--all-namespaces") || / -A\b/.test(command),
    "the pod list needs all namespaces",
  );
  assert.ok(command.includes(`runtimeClassName=="${HANDLER_NAME}"`));
});

test("the delete and the assert run only when the live RuntimeClass exists and its overhead differs from the two variables", async () => {
  const { read, pods, refuse, remove } = await readOverheadTasks();
  for (const task of [pods, refuse, remove]) {
    const conditions = conditionsOf(task);
    assert.ok(
      conditions.some((condition) =>
        condition.includes(`${read.register}.stdout`),
      ),
      `task "${task.name}" needs a condition on ${read.register}.stdout`,
    );
    assert.ok(
      conditions.some(
        (condition) =>
          condition.includes("agent_runner_spike_kata_overhead_cpu") &&
          condition.includes("agent_runner_spike_kata_overhead_memory") &&
          condition.includes("!="),
      ),
      `task "${task.name}" needs a condition that compares the live overhead with agent_runner_spike_kata_overhead_cpu and agent_runner_spike_kata_overhead_memory, so a run with a matching overhead deletes nothing`,
    );
    assert.ok(
      conditions.some((condition) => condition.includes("length > 0")),
      `task "${task.name}" needs a condition that the live overhead is not empty, so an absent RuntimeClass is not deleted`,
    );
  }
});

test("the assert refuses while a pod uses the RuntimeClass, names the pods and says to delete them", async () => {
  const { refuse, pods } = await readOverheadTasks();
  const assertion = refuse["ansible.builtin.assert"];
  assert.ok(
    String(assertion?.that).includes("length == 0"),
    "the assert passes only when the pod list is empty",
  );
  const message = assertion?.fail_msg ?? "";
  assert.ok(
    message.includes(`${pods.register}.stdout_lines`),
    "the message names the pods from the pod list",
  );
  assert.ok(/delete/i.test(message), "the message says to delete the pods");
  assert.ok(message.includes(HANDLER_NAME));
  assert.ok(/run the role again/i.test(message));
});

test("the delete uses --ignore-not-found and the diff and the apply stay as they were", async () => {
  const { remove, diff, apply } = await readOverheadTasks();
  assert.ok(
    (remove["ansible.builtin.command"]?.cmd ?? "").includes(
      "--ignore-not-found",
    ),
  );
  assert.equal(diff.check_mode, false);
  assert.equal(apply.check_mode, undefined);
});

test("every new task carries the Kata flag", async () => {
  const { read, pods, refuse, remove } = await readOverheadTasks();
  for (const task of [read, pods, refuse, remove]) {
    assert.ok(
      conditionsOf(task).includes(KATA_GUARD),
      `task "${task.name}" needs the condition ${KATA_GUARD}`,
    );
  }
});
