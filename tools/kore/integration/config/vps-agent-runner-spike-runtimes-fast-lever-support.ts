import assert from "node:assert/strict";
import {
  CLASS_TEMPLATE,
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

export async function readLeverTasks(file: string) {
  const steps = await readSteps(file);
  const read = only(
    steps,
    `get runtimeclass {{ item.handler }}${SUFFIX}`,
    file,
  );
  const apply = steps.find((step) =>
    JSON.stringify(step.vars ?? {}).includes(SUFFIX),
  );
  assert.ok(apply, `${file} needs one apply task whose vars name the class`);
  return { steps, read, refuse: refusing(steps, read.register, file), apply };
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

export function leverItems(runtime: Runtime, listed: readonly string[]) {
  return runtime.classes.filter((item) => listed.includes(item.handler));
}

export function runs(step: Step, context: Context): boolean {
  return conditionsOf(step).every((condition) => {
    const kind = /^spike_runtime\.kind == '(\w+)'$/.exec(condition)?.[1];
    if (kind !== undefined) {
      return (context["spike_runtime"] as Runtime).kind === kind;
    }
    const filled = /^(\w+) \| string \| length > 0$/.exec(condition)?.[1];
    assert.ok(
      filled,
      `task "${step.name}" has the condition ${condition}, and the spec reads only a kind test and a non-empty test`,
    );
    const value = context[filled];
    return typeof value === "string" && value.length > 0;
  });
}

export async function renderLeverClass(
  apply: Step,
  runtime: Runtime,
  item: RuntimeClass,
  cpu: string,
) {
  const context: Context = {
    ...(await contextOf(runtime, item)),
    [CPU_VARIABLE]: cpu,
  };
  const named = Object.entries(apply.vars ?? {}).map(([key, value]) => [
    key,
    interpolate(value, context),
  ]);
  const rendered = await render(CLASS_TEMPLATE, {
    ...context,
    ...Object.fromEntries(named),
  });
  return parseObject(rendered);
}
