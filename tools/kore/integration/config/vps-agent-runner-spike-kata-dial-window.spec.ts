import assert from "node:assert/strict";
import { test } from "vitest";
import {
  DROPIN_TEMPLATE as QEMU_DROPIN_TEMPLATE,
  KATA_TASKS_FILE,
  RESTART_HANDLER,
  readDefaults,
  renderTemplate,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  DROPIN_TEMPLATE,
  INSTALL_FILE,
  MAIN_FILE,
  appliesTo,
  argsOf,
  classesOf,
  contextOf,
  conditionsOf,
  moduleOf,
  readSteps,
  render,
  type Step,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";
import {
  COPY_DIR,
  COPY_FILE,
  COPY_NAME,
  COPY_VAR,
  DEFAULT_FILES,
  FAST_GUARD,
  FIXTURE,
  QEMU_GUARD,
  SOURCE_VAR,
  applyCopy,
  contentTask,
  copyTasks,
  includesOf,
  installIncludes,
  searchTask,
  replacePattern,
  searchPattern,
} from "./vps-agent-runner-spike-kata-dial-window-support.js";

const FLOOR_MS = 10000;
const DROPIN_TASK = "ansible.builtin.template";

test("the window is 30000 ms, above the 10000 ms floor of the shim, and the copies live outside the folder of the default files", async () => {
  const defaults = await readDefaults();
  const timeout = defaults["agent_runner_spike_kata_reconnect_timeout_ms"];
  assert.equal(timeout, 30000);
  assert.ok(
    typeof timeout === "number" && timeout > FLOOR_MS,
    `a value of ${FLOOR_MS} ms or less has no effect, because the shim raises it to ${FLOOR_MS} ms`,
  );
  assert.equal(
    defaults["agent_runner_spike_kata_config_dir"],
    "{{ agent_runner_spike_kata_prefix }}/share/kore/runtime-rs",
  );
  for (const file of Object.values(DEFAULT_FILES)) {
    assert.ok(
      !file.startsWith(`${COPY_DIR}/`),
      `${COPY_DIR} must not hold the default file ${file}`,
    );
  }
});

test("the containerd drop-in of each of the three runtimes points ConfigPath at its own copy and never at a default file", async () => {
  const qemu = await renderTemplate(QEMU_DROPIN_TEMPLATE);
  assert.ok(
    qemu.includes(
      `ConfigPath = '${COPY_DIR}/configuration-qemu-runtime-rs.toml'`,
    ),
    `the drop-in of kata-qemu-runtime-rs must set ConfigPath to its copy under ${COPY_DIR}`,
  );
  const fast = (await classesOf()).flatMap((runtime) =>
    runtime.kind === "kata"
      ? runtime.classes.map((item) => ({ runtime, item }))
      : [],
  );
  assert.deepEqual(
    fast.map(({ item }) => item.handler),
    ["kata-clh-runtime-rs", "kata-dragonball"],
  );
  const rendered = [qemu];
  for (const { runtime, item } of fast) {
    const text = await render(DROPIN_TEMPLATE, await contextOf(runtime, item));
    const base = DEFAULT_FILES[item.handler as keyof typeof DEFAULT_FILES];
    assert.ok(
      text.includes(`ConfigPath = '${COPY_DIR}/${base.split("/").pop()}'`),
      `the drop-in of ${item.handler} must set ConfigPath to its copy under ${COPY_DIR}`,
    );
    assert.equal(item.source, base);
    rendered.push(text);
  }
  for (const text of rendered) {
    for (const file of Object.values(DEFAULT_FILES)) {
      assert.ok(
        !text.includes(`ConfigPath = '${file}'`),
        `a drop-in still names the default file ${file}, and the shim then keeps its 10000 ms floor`,
      );
    }
  }
});

test("each copy comes before the containerd drop-in, and the drop-in restarts k3s", async () => {
  const { qemu, fast } = await installIncludes();
  const qemuSteps = await readSteps(KATA_TASKS_FILE);
  const fastSteps = await readSteps(INSTALL_FILE);
  for (const [steps, includes, template] of [
    [qemuSteps, qemu, QEMU_DROPIN_TEMPLATE.split("/").pop()],
    [fastSteps, fast, DROPIN_TEMPLATE],
  ] as const) {
    assert.equal(includes.length, 1, `one include of ${COPY_NAME} is needed`);
    const copy = steps.findIndex(
      (step) => step["ansible.builtin.include_tasks"] === COPY_NAME,
    );
    const dropin = steps.findIndex((step) => argsOf(step)["src"] === template);
    assert.ok(dropin >= 0, `a template task of ${template} is needed`);
    assert.ok(
      copy >= 0 && copy < dropin,
      `the copy must come before the drop-in, so k3s never restarts onto a ConfigPath whose file is absent`,
    );
    assert.equal(steps[dropin]?.notify, RESTART_HANDLER);
    assert.equal(steps[dropin] && moduleOf(steps[dropin]), DROPIN_TASK);
  }
});

test("the copy runs only under the Kata flag of its runtime, and never for gVisor or for a role run with the defaults", async () => {
  const { qemu, fast } = await installIncludes();
  assert.deepEqual(conditionsOf(qemu[0] as Step), [QEMU_GUARD]);
  assert.deepEqual(conditionsOf(fast[0] as Step), [FAST_GUARD]);
  const runtimes = await classesOf();
  const gvisor = runtimes.find((runtime) => runtime.kind === "gvisor");
  assert.ok(gvisor && fast[0] && !appliesTo(fast[0], gvisor));
  for (const file of [MAIN_FILE, COPY_FILE]) {
    const steps = await readSteps(file);
    assert.equal(
      includesOf(steps).length,
      0,
      `${file} must not include ${COPY_NAME}: only the Kata install and the fast runtimes may`,
    );
  }
  const defaults = await readDefaults();
  assert.equal(defaults["agent_runner_spike_kata"], false);
});

test("the copy changes only the reconnect_timeout_ms line and keeps every other line of the default file", async () => {
  const steps = await copyTasks();
  const copied = await applyCopy(steps, FIXTURE);
  const before = FIXTURE.split("\n");
  const after = copied.split("\n");
  assert.equal(after.length, before.length);
  const changed = after.flatMap((line, index) =>
    line === before[index] ? [] : [line],
  );
  assert.deepEqual(changed, ["reconnect_timeout_ms = 30000"]);
  assert.ok(
    after.includes(
      "# reconnect_timeout_ms = 3000 is the line that the shim raises to 10000",
    ),
    "a comment that names the key must stay as it is",
  );
  assert.ok(copied.endsWith("\n"), "the copy keeps the final newline");
});

test("a second run writes the same bytes, so the copy reports no change", async () => {
  const steps = await copyTasks();
  const once = await applyCopy(steps, FIXTURE);
  assert.equal(await applyCopy(steps, once), once);
  const task = contentTask(steps);
  assert.equal(argsOf(task)["dest"], COPY_VAR);
  assert.equal(argsOf(task)["remote_src"], undefined);
  assert.ok(String(argsOf(task)["content"]).includes("b64decode"));
});

test("the role never edits the default file: the copy task writes only its copy and nothing else changes the default", async () => {
  const steps = await copyTasks();
  for (const step of steps) {
    const module = moduleOf(step);
    assert.ok(
      !["ansible.builtin.lineinfile", "ansible.builtin.replace"].includes(
        module,
      ),
      `task "${step.name}" edits a file in place; the role may only write the copy`,
    );
    if (["ansible.builtin.copy", "ansible.builtin.file"].includes(module)) {
      assert.notEqual(
        argsOf(step)["dest"] ?? argsOf(step)["path"],
        SOURCE_VAR,
        `task "${step.name}" writes the default file ${SOURCE_VAR}`,
      );
    }
  }
});

test("a default file with no reconnect_timeout_ms line fails the run with the file named, instead of a copy that keeps the 10000 ms floor", async () => {
  const steps = await copyTasks();
  assert.equal(searchPattern(steps), replacePattern(steps));
  const pattern = new RegExp(searchPattern(steps), "m");
  assert.ok(pattern.test(FIXTURE));
  assert.ok(
    !pattern.test(
      FIXTURE.split("\n")
        .filter((line) => !line.startsWith("reconnect_timeout_ms"))
        .join("\n"),
    ),
  );
  const assertion = searchTask(steps);
  const message = String(argsOf(assertion)["fail_msg"]);
  assert.ok(message.includes(SOURCE_VAR), "the message must name the file");
  assert.match(message, /reconnect_timeout_ms/);
  assert.match(message, /[Rr]un the role/);
});

test("the reads run in check mode and the copy has no check-mode guard, so a check-mode run on a fresh host reports the copy as a change", async () => {
  const steps = await copyTasks();
  const reads = steps.filter((step) =>
    ["ansible.builtin.stat", "ansible.builtin.slurp"].includes(moduleOf(step)),
  );
  assert.equal(reads.length, 2);
  for (const step of reads) {
    assert.equal(
      step.check_mode,
      false,
      `task "${step.name}" needs check_mode: false`,
    );
  }
  const copy = contentTask(steps);
  assert.ok(!JSON.stringify(copy).includes("ansible_check_mode"));
  const absent = steps.find((step) => {
    const that = String(argsOf(step)["that"] ?? "");
    return that.includes("stat.exists") && !that.includes("search(");
  });
  assert.ok(
    absent,
    "an assert must fail a real run when the default file is absent",
  );
  assert.match(String(argsOf(absent)["that"]), /ansible_check_mode/);
  assert.match(String(argsOf(absent)["fail_msg"]), /[Rr]un the role/);
});
