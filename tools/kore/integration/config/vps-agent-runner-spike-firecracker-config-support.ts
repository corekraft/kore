import assert from "node:assert/strict";
import {
  BIN_DIR,
  CONFIG_COPY,
  INSTALL_FILE,
  argOf,
  failsWith,
  flatDefaults,
  moduleOf,
  readSteps,
  render,
  taskMentioning,
  valueOf,
  type Defaults,
  type DevTask,
} from "./vps-agent-runner-spike-firecracker-support.js";

const DIAL_TIMEOUT = 45000;
const RECONNECT_TIMEOUT = 45000;
const OTHER_RUNTIMES_RECONNECT_TIMEOUT = 30000;
const DEFAULT_CONFIG =
  "/opt/kata/share/defaults/kata-containers/runtime-rs/configuration-rs-fc.toml";
const FIXTURE = [
  "[hypervisor.firecracker]",
  'path = "/opt/kata/bin/firecracker"',
  'kernel = "/opt/kata/share/kata-containers/vmlinux.container"',
  'image = "/opt/kata/share/kata-containers/kata-containers.img"',
  "# path = the line that the copy points to the installed binary",
  'valid_hypervisor_paths = ["/opt/kata/bin/firecracker"]',
  'jailer_path = "/opt/kata/bin/jailer"',
  'valid_jailer_paths = ["/opt/kata/bin/jailer"]',
  "",
  "[agent.kata]",
  "kernel_modules = []",
  "dial_timeout_ms = 45000",
  "cdh_api_timeout_ms = 50000",
  "create_container_timeout = 30",
  "",
];

function applyCopy(task: DevTask, defaults: Defaults, source: string): string {
  const content = argOf(task, "content");
  const vars = valueOf(task, "vars");
  assert.ok(vars !== null && typeof vars === "object", "the copy needs vars");
  const lines = Object.fromEntries(
    Object.entries(vars).map(([name, line]) => [
      name,
      render(String(line), defaults),
    ]),
  );
  const steps = [
    ...content.matchAll(/regex_replace\('\(\?m\)([^']*)', (\w+)\)/g),
  ];
  assert.ok(
    steps.length > 0,
    "the content must use regex_replace('(?m)<pattern>', <var>) so a spec can read it",
  );
  let out = source;
  for (const [, pattern, name] of steps) {
    const line = name === undefined ? undefined : lines[name];
    assert.ok(
      pattern !== undefined && line !== undefined,
      `the replacement ${String(name)} must be a var of the task`,
    );
    out = out.replace(new RegExp(pattern, "gm"), (...match) =>
      line.replaceAll("\\1", String(match[1])),
    );
  }
  return out;
}

function expectedLine(line: string): string[] {
  const replaced: [string, string][] = [
    ["path = ", `path = "${BIN_DIR}/firecracker"`],
    ["jailer_path = ", `jailer_path = "${BIN_DIR}/jailer"`],
    [
      "valid_hypervisor_paths = ",
      `valid_hypervisor_paths = ["${BIN_DIR}/firecracker"]`,
    ],
    ["valid_jailer_paths = ", `valid_jailer_paths = ["${BIN_DIR}/jailer"]`],
  ];
  const hit = replaced.find(([start]) => line.startsWith(start));
  if (hit) {
    return [hit[1]];
  }
  if (line.startsWith("dial_timeout_ms = ")) {
    return [line, `reconnect_timeout_ms = ${String(RECONNECT_TIMEOUT)}`];
  }
  return [line];
}

export async function assertConfigCopyChangesOnlyTheNamedLines(): Promise<void> {
  const defaults = await flatDefaults();
  assert.equal(
    defaults["agent_runner_spike_firecracker_reconnect_timeout_ms"],
    RECONNECT_TIMEOUT,
  );
  assert.equal(
    defaults["agent_runner_spike_kata_reconnect_timeout_ms"],
    OTHER_RUNTIMES_RECONNECT_TIMEOUT,
    "the other runtimes keep their own dial window",
  );
  assert.ok(
    RECONNECT_TIMEOUT >= DIAL_TIMEOUT,
    "Kata refuses a configuration whose reconnect_timeout_ms is below its dial_timeout_ms",
  );
  const tasks = await readSteps(INSTALL_FILE);
  const copy = taskMentioning(
    tasks,
    "{{ agent_runner_spike_firecracker_config }}",
    "ansible.builtin.copy",
  );
  assert.equal(render(argOf(copy, "dest"), defaults), CONFIG_COPY);
  const read = tasks.find((task) => moduleOf(task) === "ansible.builtin.slurp");
  assert.ok(read, "the install needs a slurp of the default configuration");
  assert.equal(read.check_mode, false);
  assert.equal(render(argOf(read, "src"), defaults), DEFAULT_CONFIG);
  failsWith(
    taskMentioning(tasks, "reconnect_timeout_ms", "ansible.builtin.assert"),
    "dial_timeout_ms",
    "reconnect_timeout_ms",
  );
  const copied = applyCopy(copy, defaults, FIXTURE.join("\n")).split("\n");
  assert.deepEqual(copied, FIXTURE.flatMap(expectedLine));
  assert.ok(copied.includes(`dial_timeout_ms = ${String(DIAL_TIMEOUT)}`));
  assert.ok(!copied.some((line) => line.includes("30000")));
  const withoutJailer = FIXTURE.filter((line) => !line.includes("jailer"));
  assert.ok(
    !applyCopy(copy, defaults, withoutJailer.join("\n")).includes("jailer"),
    "a default without a jailer line must get none",
  );
}
