import assert from "node:assert/strict";
import { test } from "vitest";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  INSTALL_FILE,
  UNDO_FILE,
  assertOf,
  classesOf,
  cmdOf,
  conditionsOf,
  contextOf,
  interpolate,
  moduleOf,
  type Runtime,
  type Step,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";
import {
  CPU_VARIABLE,
  LEVER_LOOP,
  SUFFIX,
  leverItems,
  readLeverTasks,
  readLeverUndo,
  renderLeverClass,
  runs,
} from "./vps-agent-runner-spike-runtimes-fast-lever-support.js";

const LISTED = ["kata-dragonball"];
const LOWER_CPU = "50m";

async function contextWith(runtime: Runtime, cpu: string) {
  return { ...(await contextOf(runtime)), [CPU_VARIABLE]: cpu };
}

function readsOnly(step: Step): boolean {
  return step.check_mode === false && step.changed_when === false;
}

function inOrder(steps: readonly Step[], list: readonly Step[]): boolean {
  const order = list.map((step) => steps.indexOf(step));
  return order.every((at, index) => at > (order[index - 1] ?? -1));
}

test("the defaults add no extra class: the cpu variable is empty and the list names only kata-dragonball", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[CPU_VARIABLE], "");
  assert.deepEqual(
    defaults["agent_runner_spike_lever_overhead_classes"],
    LISTED,
  );
});

test("an empty cpu variable runs no task that reads or applies an extra class, but the undo still deletes it", async () => {
  const { steps } = await readLeverTasks(INSTALL_FILE);
  const { remove } = await readLeverUndo(UNDO_FILE);
  const lever = steps.filter((step) =>
    JSON.stringify(step).includes(CPU_VARIABLE),
  );
  assert.equal(
    lever.length,
    3,
    "the install needs a read, a guard and an apply",
  );
  for (const runtime of await classesOf()) {
    for (const step of lever) {
      assert.equal(runs(step, await contextWith(runtime, "")), false);
    }
  }
  assert.ok(!JSON.stringify(remove).includes(CPU_VARIABLE));
});

test("the value 50m applies kata-dragonball-oh with the handler of kata-dragonball, cpu 50m and the memory of the kata variable, and no other class", async () => {
  const { apply } = await readLeverTasks(INSTALL_FILE);
  const defaults = await readDefaults();
  const memory = defaults["agent_runner_spike_kata_overhead_memory"];
  assert.equal(apply.loop, LEVER_LOOP);
  const created: unknown[] = [];
  for (const runtime of await classesOf()) {
    if (runs(apply, await contextWith(runtime, LOWER_CPU))) {
      for (const item of leverItems(runtime, LISTED)) {
        created.push(await renderLeverClass(apply, runtime, item, LOWER_CPU));
      }
    }
  }
  assert.deepEqual(created, [
    {
      apiVersion: "node.k8s.io/v1",
      kind: "RuntimeClass",
      metadata: { name: `kata-dragonball${SUFFIX}` },
      handler: "kata-dragonball",
      overhead: { podFixed: { memory, cpu: LOWER_CPU } },
    },
  ]);
});

test("the class of the handler keeps its name and its cpu overhead of 100m, so the overhead that cannot change is never touched", async () => {
  const { apply } = await readLeverTasks(INSTALL_FILE);
  const dragonball = (await classesOf())[1] as Runtime;
  const item = leverItems(dragonball, LISTED)[0] as Runtime["classes"][number];
  const base = await renderLeverClass(
    { ...apply, vars: {} },
    dragonball,
    item,
    LOWER_CPU,
  );
  assert.deepEqual(base, {
    apiVersion: "node.k8s.io/v1",
    kind: "RuntimeClass",
    metadata: { name: "kata-dragonball" },
    handler: "kata-dragonball",
    overhead: { podFixed: { memory: "200Mi", cpu: "100m" } },
  });
});

test("no extra-class task notifies a handler or writes a file, so k3s does not restart", async () => {
  const { steps } = await readLeverTasks(INSTALL_FILE);
  const undo = await readLeverUndo(UNDO_FILE);
  const lever = [
    ...steps.filter((step) => JSON.stringify(step).includes(SUFFIX)),
    undo.pods,
    undo.refuse,
    undo.remove,
  ];
  assert.equal(lever.length, 6);
  for (const step of lever) {
    assert.equal(step.notify, undefined, `task "${step.name}" must not notify`);
    assert.equal(step.listen, undefined);
    assert.match(
      moduleOf(step),
      /command|assert/,
      `task "${step.name}" must write no file`,
    );
  }
});

test("a live extra class with another cpu overhead stops the run, and the message names the class, both values and the fix", async () => {
  const { read, refuse, apply, steps } = await readLeverTasks(INSTALL_FILE);
  assert.ok(readsOnly(read));
  assert.match(cmdOf(read), /--ignore-not-found/);
  assert.ok(inOrder(steps, [read, refuse, apply]));
  assert.equal(apply.check_mode, undefined);
  assert.match(String(apply.changed_when), /'unchanged' not in/);
  const { that, fail_msg } = assertOf(refuse);
  assert.match(
    String(that),
    /in \['', agent_runner_spike_lever_overhead_cpu\]/,
  );
  const message = interpolate(fail_msg ?? "", {
    item: { item: { handler: "kata-dragonball" }, stdout: "100m" },
    [CPU_VARIABLE]: LOWER_CPU,
  });
  for (const part of [
    "kata-dragonball-oh",
    "100m",
    LOWER_CPU,
    "delete runtimeclass kata-dragonball-oh",
    "run the role again",
  ]) {
    assert.ok(
      message.includes(part),
      `the message must name ${part}: ${message}`,
    );
  }
});

test("the undo reads the pods of each extra class, refuses while one runs, then deletes the class with --ignore-not-found", async () => {
  const { steps, pods, refuse, remove } = await readLeverUndo(UNDO_FILE);
  assert.ok(inOrder(steps, [pods, refuse, remove]));
  assert.ok(readsOnly(pods));
  assert.deepEqual([pods.loop, remove.loop], [LEVER_LOOP, LEVER_LOOP]);
  assert.match(cmdOf(remove), /--ignore-not-found/);
  for (const step of [pods, refuse, remove]) {
    assert.ok(
      conditionsOf(step).some((condition) => condition.includes("stat.exists")),
    );
  }
  assert.match(assertOf(refuse).fail_msg ?? "", /Delete .*run the role again/);
});
