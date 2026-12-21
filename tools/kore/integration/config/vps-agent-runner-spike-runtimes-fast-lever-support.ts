import assert from "node:assert/strict";
import {
  CLASS_TEMPLATE,
  classesOf,
  type Context,
  type Runtime,
  type RuntimeClass,
  type Step,
  cmdOf,
  conditionsOf,
  contextOf,
  interpolate,
  parseObject,
  readSteps,
  render,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

export const CPU_VARIABLE = "agent_runner_spike_lever_overhead_cpu";
export const MEMORY_VARIABLE = "agent_runner_spike_lever_overhead_memory";
export const SUFFIX = "-oh";
export const LEVER_LOOP =
  "{{ spike_runtime.classes | selectattr('handler', 'in', agent_runner_spike_lever_overhead_classes) | list }}";

function only(steps: readonly Step[], fragment: string, file: string): Step {
  const found = steps.filter((step) => cmdOf(step).includes(fragment));
  assert.equal(found.length, 1, `${file} needs one task that runs ${fragment}`);
  return found[0] as Step;
}

function refusing(steps: readonly Step[], register: unknown, file: string) {
  const found = steps.find(
    (step) =>
      step["ansible.builtin.assert"] !== undefined &&
      JSON.stringify(step).includes(String(register)),
  );
  assert.ok(found, `${file} needs one assert on ${String(register)}`);
  return found;
}

export async function readLeverTasks(file: string, field = "cpu") {
  const steps = await readSteps(file);
  const read = only(
    steps,
    `get runtimeclass {{ item.handler }}${SUFFIX} --ignore-not-found -o jsonpath={.overhead.podFixed.${field}}`,
    file,
  );
  const named = steps.filter((step) =>
    JSON.stringify(step.vars ?? {}).includes(SUFFIX),
  );
  const ofLever = named.filter(
    (step) =>
      JSON.stringify(step.vars).includes(MEMORY_VARIABLE) ===
      (field === "memory"),
  );
  const diff = named.find((step) => cmdOf(step).includes("diff -f -"));
  const apply = ofLever.find((step) => cmdOf(step).includes("apply -f -"));
  assert.ok(diff, `${file} needs one diff task whose vars name the class`);
  assert.ok(
    apply,
    `${file} needs one ${field} apply task whose vars name the class`,
  );
  const refuse = refusing(steps, read.register, file);
  return { steps, read, refuse, diff, apply };
}

export async function readLeverUndo(file: string) {
  const steps = await readSteps(file);
  const pods = only(
    steps,
    `runtimeClassName=="{{ item.handler }}${SUFFIX}"`,
    file,
  );
  const remove = only(
    steps,
    `delete runtimeclass {{ item.handler }}${SUFFIX}`,
    file,
  );
  return { steps, pods, remove, refuse: refusing(steps, pods.register, file) };
}

export function extraClass(memory: string, cpu: string) {
  return {
    apiVersion: "node.k8s.io/v1",
    kind: "RuntimeClass",
    metadata: { name: `kata-dragonball${SUFFIX}` },
    handler: "kata-dragonball",
    overhead: { podFixed: { memory, cpu } },
  };
}

export function leverItems(runtime: Runtime, listed: readonly string[]) {
  return runtime.classes.filter((item) => listed.includes(item.handler));
}

function holds(condition: string, step: Step, context: Context): boolean {
  const kind = /^spike_runtime\.kind == '(\w+)'$/.exec(condition)?.[1];
  if (kind !== undefined) {
    return (context["spike_runtime"] as Runtime).kind === kind;
  }
  const test = /^(\w+) \| string \| length (>|==) 0$/.exec(condition);
  assert.ok(
    test,
    `task "${step.name}" has the condition ${condition}, and the spec reads only a kind test and a test for a non-empty or an empty variable`,
  );
  const value = context[test[1] as string];
  const filled = typeof value === "string" && value.length > 0;
  return test[2] === ">" ? filled : !filled;
}

export function runs(step: Step, context: Context): boolean {
  return conditionsOf(step).every((condition) =>
    condition.split(" or ").some((part) => holds(part, step, context)),
  );
}

function fallBack(text: string, context: Context): string {
  return text.replace(
    /\{\{ (\w+) \| default\((\w+), true\) \}\}/g,
    (_match, name: string, fallback: string) =>
      String(context[name] === "" ? context[fallback] : context[name]),
  );
}

export async function renderLeverClass(
  apply: Step,
  runtime: Runtime,
  item: RuntimeClass,
  cpu: string,
  memory = "",
) {
  const context: Context = {
    ...(await contextOf(runtime, item)),
    [CPU_VARIABLE]: cpu,
    [MEMORY_VARIABLE]: memory,
  };
  const named = Object.entries(apply.vars ?? {}).map(([key, value]) => [
    key,
    interpolate(fallBack(value, context), context),
  ]);
  const rendered = await render(CLASS_TEMPLATE, {
    ...context,
    ...Object.fromEntries(named),
  });
  return parseObject(rendered);
}

export const LISTED = ["kata-dragonball"];

export async function contextWith(runtime: Runtime, cpu: string, memory = "") {
  return {
    ...(await contextOf(runtime)),
    [CPU_VARIABLE]: cpu,
    [MEMORY_VARIABLE]: memory,
  };
}

export async function createdBy(step: Step, cpu: string, memory: string) {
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
