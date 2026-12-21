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
  MEMORY_VARIABLE,
  SUFFIX,
  extraClass,
  leverItems,
  readLeverTasks,
  readLeverUndo,
  renderLeverClass,
  runs,
} from "./vps-agent-runner-spike-runtimes-fast-lever-support.js";

const LISTED = ["kata-dragonball"];
const LOWER_CPU = "50m";
const LARGER_MEMORY = "1224Mi";
const KATA_CPU = "100m";
const KATA_MEMORY = "200Mi";

async function contextWith(runtime: Runtime, cpu: string, memory = "") {
  return {
    ...(await contextOf(runtime)),
    [CPU_VARIABLE]: cpu,
    [MEMORY_VARIABLE]: memory,
  };
}

async function createdBy(step: Step, cpu: string, memory: string) {
  const created: unknown[] = [];
  for (const runtime of await classesOf()) {
    if (runs(step, await contextWith(runtime, cpu, memory))) {
      for (const item of leverItems(runtime, LISTED)) {
        created.push(await renderLeverClass(step, runtime, item, cpu, memory));
      }
    }
  }
  return created;
}

function readsOnly(step: Step): boolean {
  return step.check_mode === false && step.changed_when === false;
}

function inOrder(steps: readonly Step[], list: readonly Step[]): boolean {
  const order = list.map((step) => steps.indexOf(step));
  return order.every((at, index) => at > (order[index - 1] ?? -1));
}

test("the defaults add no extra class: both lever variables are empty and the list names only kata-dragonball", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[CPU_VARIABLE], "");
  assert.equal(defaults[MEMORY_VARIABLE], "");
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
    4,
    "the install needs a read, a guard, a diff and an apply",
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
  assert.equal(lever.length, 9);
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

test("an empty memory variable runs no task that reads, shows or applies an extra class, but the undo still deletes it", async () => {
  const { steps } = await readLeverTasks(INSTALL_FILE, "memory");
  const { remove } = await readLeverUndo(UNDO_FILE);
  const lever = steps.filter((step) =>
    JSON.stringify(step).includes(MEMORY_VARIABLE),
  );
  assert.equal(lever.length, 4);
  for (const runtime of await classesOf()) {
    for (const step of lever) {
      assert.equal(runs(step, await contextWith(runtime, "")), false);
    }
  }
  assert.ok(!JSON.stringify(remove).includes(MEMORY_VARIABLE));
});

test("a memory value alone reads and guards only the memory, a cpu value alone only the cpu, and either one shows and applies the class", async () => {
  const cpu = await readLeverTasks(INSTALL_FILE, "cpu");
  const memory = await readLeverTasks(INSTALL_FILE, "memory");
  const kata = (await classesOf())[1] as Runtime;
  const guards = [memory.read, memory.refuse, cpu.read, cpu.refuse];
  const cases = [
    { cpu: "", memory: LARGER_MEMORY, guarded: [true, true, false, false] },
    { cpu: LOWER_CPU, memory: "", guarded: [false, false, true, true] },
  ];
  for (const { guarded, ...values } of cases) {
    const context = await contextWith(kata, values.cpu, values.memory);
    assert.deepEqual(
      guards.map((step) => runs(step, context)),
      guarded,
    );
    assert.equal(runs(memory.diff, context), true);
    assert.equal(runs(memory.apply, context), true);
  }
});

test("no extra-class task runs for a runtime that is not Kata, whatever the lever values", async () => {
  const lever = await readLeverTasks(INSTALL_FILE, "memory");
  const gvisor = (await classesOf())[2] as Runtime;
  const context = await contextWith(gvisor, LOWER_CPU, LARGER_MEMORY);
  assert.equal(gvisor.kind, "gvisor");
  for (const step of [lever.read, lever.refuse, lever.diff, lever.apply]) {
    assert.equal(runs(step, context), false);
  }
});

test("the value 1224Mi applies kata-dragonball-oh with the handler of kata-dragonball, memory 1224Mi and the cpu of the kata variable, and no other class", async () => {
  const { apply } = await readLeverTasks(INSTALL_FILE, "memory");
  assert.equal(apply.loop, LEVER_LOOP);
  assert.deepEqual(await createdBy(apply, "", LARGER_MEMORY), [
    extraClass(LARGER_MEMORY, KATA_CPU),
  ]);
});

test("the two levers together apply and show kata-dragonball-oh with cpu 50m and memory 1224Mi, and the show is a read that works in check mode", async () => {
  const { apply, diff } = await readLeverTasks(INSTALL_FILE, "memory");
  assert.equal(diff.check_mode, false);
  assert.match(String(diff.changed_when), /rc == 1/);
  assert.match(String(diff.failed_when), /rc not in \[0, 1\]/);
  for (const step of [apply, diff]) {
    assert.deepEqual(await createdBy(step, LOWER_CPU, LARGER_MEMORY), [
      extraClass(LARGER_MEMORY, LOWER_CPU),
    ]);
  }
});

test("the class of the handler keeps its memory overhead of 200Mi and its cpu overhead of 100m, whatever the lever values", async () => {
  const { apply } = await readLeverTasks(INSTALL_FILE, "memory");
  const dragonball = (await classesOf())[1] as Runtime;
  const item = leverItems(dragonball, LISTED)[0] as Runtime["classes"][number];
  for (const [cpu, memory] of [
    ["", ""],
    ["", LARGER_MEMORY],
    [LOWER_CPU, LARGER_MEMORY],
  ] as const) {
    const base = await renderLeverClass(
      { ...apply, vars: {} },
      dragonball,
      item,
      cpu,
      memory,
    );
    assert.deepEqual(base, {
      ...extraClass(KATA_MEMORY, KATA_CPU),
      metadata: { name: "kata-dragonball" },
    });
  }
});

test("a live extra class with another memory overhead stops the run, and the message names the class, both values, the variable and the one command that fixes it", async () => {
  const { read, refuse, diff, apply, steps } = await readLeverTasks(
    INSTALL_FILE,
    "memory",
  );
  assert.ok(readsOnly(read));
  assert.equal(read.loop, LEVER_LOOP);
  assert.match(cmdOf(read), /--ignore-not-found/);
  assert.ok(inOrder(steps, [read, refuse, diff, apply]));
  const { that, fail_msg } = assertOf(refuse);
  assert.ok(String(that).includes(`in ['', ${MEMORY_VARIABLE}]`));
  const message = interpolate(fail_msg ?? "", {
    item: { item: { handler: "kata-dragonball" }, stdout: KATA_MEMORY },
    [MEMORY_VARIABLE]: LARGER_MEMORY,
  });
  for (const part of [
    "kata-dragonball-oh",
    KATA_MEMORY,
    LARGER_MEMORY,
    MEMORY_VARIABLE,
    "k3s kubectl delete runtimeclass kata-dragonball-oh",
    "run the role again",
  ]) {
    assert.ok(message.includes(part), `the message must name ${part}`);
  }
});
