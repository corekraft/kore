import assert from "node:assert/strict";
import {
  CLASS_TEMPLATE,
  CLASS_TEMPLATE_NAME,
  CONFIG_COPY,
  DROPIN,
  DROPIN_TEMPLATE,
  HANDLER,
  HANDLERS_FILE,
  INSTALL_FILE,
  KATA_PREFIX,
  RESTART_HANDLER,
  argOf,
  assertInOrder,
  assertOnRegister,
  assertOnlyReadsBefore,
  assertReads,
  commandOf,
  failsWith,
  flatDefaults,
  readSteps,
  readText,
  render,
  taskMentioning,
  valueOf,
} from "./vps-agent-runner-spike-firecracker-support.js";

export async function assertAbsentPrerequisitesNameTheFix(): Promise<void> {
  const tasks = await readSteps(INSTALL_FILE);
  const kataMarker = taskMentioning(
    tasks,
    "agent_runner_spike_kata_prefix }}/.kore-version",
    "ansible.builtin.command",
  );
  const pool = taskMentioning(
    tasks,
    "dmsetup status",
    "ansible.builtin.command",
  );
  const dropin = taskMentioning(
    tasks,
    "20-devmapper.toml",
    "ansible.builtin.stat",
  );
  const config = taskMentioning(
    tasks,
    "{{ agent_runner_spike_firecracker_source }}",
    "ansible.builtin.stat",
  );
  const readers = [kataMarker, pool, dropin, config];
  const [markerCheck, poolCheck, dropinCheck, configCheck] = readers.map(
    (reader) => assertOnRegister(tasks, reader),
  );
  assert.ok(markerCheck && poolCheck && dropinCheck && configCheck);
  readers.forEach(assertReads);
  failsWith(markerCheck, "agent_runner_spike_kata", "H2-pool");
  failsWith(
    poolCheck,
    "agent_runner_spike_devmapper_pool",
    "agent_runner_spike_devmapper",
    "H2-pool",
  );
  failsWith(
    dropinCheck,
    "20-devmapper.toml",
    "agent_runner_spike_devmapper",
    "H2-pool",
  );
  failsWith(configCheck, "configuration-rs-fc.toml", "H2-pool");
  const checks = [markerCheck, poolCheck, dropinCheck, configCheck];
  const last = checks.reduce((a, b) =>
    tasks.indexOf(a) > tasks.indexOf(b) ? a : b,
  );
  assertOnlyReadsBefore(tasks, last);
}

function tableOf(text: string, header: string): string {
  const start = text.indexOf(`[${header}]`);
  assert.ok(start >= 0, `the drop-in needs the table [${header}]`);
  const next = text.indexOf("\n[", start + 1);
  return text.slice(start, next < 0 ? undefined : next);
}

export async function assertDropinNamesRuntimeAndSnapshotter(): Promise<void> {
  const defaults = await flatDefaults();
  const tasks = await readSteps(INSTALL_FILE);
  const write = taskMentioning(
    tasks,
    "firecracker-dropin.toml.j2",
    "ansible.builtin.template",
  );
  assert.equal(render(argOf(write, "dest"), defaults), DROPIN);
  assert.equal(write.notify, RESTART_HANDLER);
  assert.ok(
    (await readText(HANDLERS_FILE)).includes(`name: ${RESTART_HANDLER}`),
    `the handler ${RESTART_HANDLER} must exist in ${HANDLERS_FILE}`,
  );
  const rendered = render(await readText(DROPIN_TEMPLATE), defaults);
  const prefix = "plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes";
  const runtime = tableOf(rendered, `${prefix}.'${HANDLER}'`);
  assert.ok(
    runtime.includes("runtime_type = 'io.containerd.kata-firecracker.v2'"),
  );
  assert.ok(runtime.includes("snapshotter = 'devmapper'"));
  assert.ok(
    runtime.includes(
      `runtime_path = '${KATA_PREFIX}/runtime-rs/bin/containerd-shim-kata-v2'`,
    ),
  );
  const options = tableOf(rendered, `${prefix}.'${HANDLER}'.options`);
  assert.ok(options.includes(`ConfigPath = '${CONFIG_COPY}'`));
  assert.ok(
    !options.includes("snapshotter"),
    "snapshotter belongs to the runtime table",
  );
  assert.ok(
    !rendered.includes("default_snapshotter") &&
      !rendered.includes("io.containerd.cri.v1.images"),
    "the drop-in must not change the default snapshotter of any other pod",
  );
  assert.equal(
    rendered.match(/runtimes\.'[^']+'\]/g)?.length,
    1,
    "the drop-in must name only the one handler",
  );
}

export async function assertRuntimeClassDiffRunsBeforeTheApply(): Promise<void> {
  const defaults = await flatDefaults();
  const tasks = await readSteps(INSTALL_FILE);
  const diff = taskMentioning(tasks, "kubectl diff", "ansible.builtin.command");
  const apply = taskMentioning(
    tasks,
    "kubectl apply",
    "ansible.builtin.command",
  );
  for (const task of [diff, apply]) {
    assert.ok(JSON.stringify(task).includes(CLASS_TEMPLATE_NAME));
    const loop = render(JSON.stringify(valueOf(task, "loop")), defaults);
    assert.ok(loop.includes(`"handler":"${HANDLER}"`));
    assert.ok(
      JSON.stringify(valueOf(task, "vars")).includes('"kind":"kata"'),
      "the Kata kind gives the class the overhead variables of the other Kata runtimes",
    );
  }
  assert.equal(
    diff.check_mode,
    false,
    "the diff must only read, also in check mode",
  );
  assert.ok(String(diff.changed_when).includes("rc == 1"));
  assert.ok(String(diff.failed_when).includes("not in [0, 1]"));
  assert.notEqual(
    apply.check_mode,
    false,
    "the apply must not run in check mode",
  );
  assert.ok(commandOf(apply).startsWith("k3s kubectl apply"));
  assertInOrder(tasks, diff, apply);
  const template = await readText(CLASS_TEMPLATE);
  assert.ok(template.includes("handler: {{ item.handler }}"));
  assert.ok(template.includes("agent_runner_spike_kata_overhead_memory"));
  assert.ok(template.includes("agent_runner_spike_kata_overhead_cpu"));
}
