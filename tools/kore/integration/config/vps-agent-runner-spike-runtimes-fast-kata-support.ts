import assert from "node:assert/strict";
import {
  QEMU_COPY,
  readDefaults,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  CLASS_TEMPLATE,
  DROPIN_TEMPLATE,
  CHECK_MODE_ONLY,
  type Runtime,
  type RuntimeClass,
  type Step,
  argsOf,
  assertOf,
  cmdOf,
  contextOf,
  moduleOf,
  parseObject,
  render,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

const READ_MODULES = [
  "ansible.builtin.command",
  "ansible.builtin.stat",
  "ansible.builtin.slurp",
  "ansible.builtin.find",
];

export function checkKataAsserts(asserts: readonly Step[]): void {
  for (const step of asserts) {
    const message = assertOf(step).fail_msg ?? "";
    assert.ok(
      message.length > 60,
      `task "${step.name}" needs a fail_msg that says what is missing and what to do`,
    );
    assert.match(
      message,
      /[Rr]un the role/,
      `task "${step.name}" must tell the reader to run the role again`,
    );
    assert.ok(
      !String(step.when ?? "").includes(CHECK_MODE_ONLY),
      `task "${step.name}" must run in check mode, because the files exist before the apply`,
    );
  }
}

export function checkReadsOnly(steps: readonly Step[]): void {
  const reads = steps.filter((step) => step.check_mode === false);
  assert.ok(reads.length >= 5);
  for (const step of reads) {
    assert.ok(
      READ_MODULES.includes(moduleOf(step)),
      `task "${step.name}" runs in check mode, so it may only read`,
    );
    const isDiff = cmdOf(step).includes("kubectl diff");
    if (moduleOf(step) === "ansible.builtin.command" && !isDiff) {
      assert.equal(
        step.changed_when,
        false,
        `task "${step.name}" only reads; it needs changed_when: false`,
      );
    }
  }
}

export async function checkDropin(
  runtime: Runtime,
  item: RuntimeClass,
  qemu: string,
): Promise<void> {
  const rendered = await render(
    DROPIN_TEMPLATE,
    await contextOf(runtime, item),
  );
  const header = `[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.'${item.handler}']`;
  assert.ok(
    rendered.startsWith(`${header}\n  runtime_type = '${item.runtime_type}'\n`),
  );
  if (runtime.kind === "kata") {
    assert.equal(item.runtime_type, `io.containerd.${item.handler}.v2`);
    assert.equal(
      rendered,
      qemu
        .replaceAll("kata-qemu-runtime-rs", item.handler)
        .replace(QEMU_COPY, item.config),
      `the drop-in of ${item.handler} must match the qemu drop-in, with its own handler and configuration`,
    );
    return;
  }
  assert.equal(
    rendered,
    `${header}\n  runtime_type = 'io.containerd.runsc.v1'\n\n${header.slice(0, -1)}.options]\n  TypeUrl = 'io.containerd.runsc.v1.options'\n  ConfigPath = '${item.config}'\n`,
  );
  assert.doesNotMatch(
    rendered,
    /runtime_path|privileged_without_host_devices|annotations/,
  );
}

export async function checkRuntimeClass(
  runtime: Runtime,
  item: RuntimeClass,
): Promise<void> {
  const defaults = await readDefaults();
  const object = parseObject(
    await render(CLASS_TEMPLATE, await contextOf(runtime, item)),
  ) as {
    metadata: { name: string };
    handler: string;
    overhead?: unknown;
    scheduling?: unknown;
  };
  assert.equal(object.metadata.name, item.handler);
  assert.equal(object.handler, item.handler);
  assert.equal(object.scheduling, undefined);
  const overhead = {
    podFixed: {
      cpu: defaults["agent_runner_spike_kata_overhead_cpu"],
      memory: defaults["agent_runner_spike_kata_overhead_memory"],
    },
  };
  assert.deepEqual(
    object.overhead,
    runtime.kind === "kata" ? overhead : undefined,
  );
}

export function checkClassSteps(steps: readonly Step[]): void {
  const lookup = `{{ lookup('ansible.builtin.template', '${CLASS_TEMPLATE}') }}`;
  const diff = steps.find((step) => cmdOf(step) === "k3s kubectl diff -f -");
  const apply = steps.find((step) => cmdOf(step) === "k3s kubectl apply -f -");
  assert.ok(
    diff && apply,
    "tasks/runtimes-fast.yaml needs one kubectl diff task and one kubectl apply task",
  );
  for (const step of [diff, apply]) {
    assert.equal(argsOf(step)["stdin"], lookup);
    assert.equal(step.loop, "{{ spike_runtime.classes }}");
  }
  assert.equal(diff.check_mode, false);
  assert.match(String(diff.failed_when), /\[0, 1\]/);
  assert.match(String(diff.changed_when), /== 1/);
  assert.equal(
    apply.check_mode,
    undefined,
    "the apply must not run with check_mode: false, so a check-mode run changes nothing",
  );
  assert.ok(steps.indexOf(diff) < steps.indexOf(apply));
}
