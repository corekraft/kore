import assert from "node:assert/strict";
import { test } from "vitest";
import {
  PREFIX,
  readDefaults,
  renderTemplate,
  DROPIN_TEMPLATE as QEMU_DROPIN_TEMPLATE,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  checkDropin,
  checkKataAsserts,
  checkReadsOnly,
} from "./vps-agent-runner-spike-runtimes-fast-kata-support.js";
import {
  NAMES,
  MAIN_FILE,
  INSTALL_NAME,
  UNDO_NAME,
  INSTALL_FILE,
  UNDO_FILE,
  DROPIN_TEMPLATE,
  RESTART_HANDLER,
  DROPIN_DIR,
  KATA,
  type Step,
  argsOf,
  assertOf,
  classesOf,
  cmdOf,
  conditionsOf,
  expand,
  moduleOf,
  readRuntimes,
  readSteps,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

const RUNTIME_FLAG = /agent_runner_spike_(clh|dragonball|runsc)/;

test("every task of the three runtimes runs only when its own flag is true, and a run with the defaults runs none of them", async () => {
  const defaults = await readDefaults();
  const runtimes = await readRuntimes();
  const main = await readSteps(MAIN_FILE);
  for (const name of NAMES) {
    const flag = `agent_runner_spike_${name}`;
    const runtime = runtimes[name];
    assert.equal(runtime?.flag, flag);
    assert.equal(runtime?.install, `{{ ${flag} }}`);
    assert.equal(runtime?.remove, `{{ ${flag}_remove }}`);
    for (const [suffix, file] of [
      ["", INSTALL_NAME],
      ["_remove", UNDO_NAME],
    ] as const) {
      assert.equal(
        defaults[`${flag}${suffix}`],
        false,
        `${flag}${suffix} must default to false, so a run with the defaults skips it`,
      );
      const includes = main.filter(
        (step) =>
          step["ansible.builtin.include_tasks"] === file &&
          step.vars?.["spike_runtime"] ===
            `{{ agent_runner_spike_fast_runtimes.${name} }}`,
      );
      assert.equal(
        includes.length,
        1,
        `tasks/main.yaml needs one include_tasks of ${file} with vars spike_runtime set to agent_runner_spike_fast_runtimes.${name}`,
      );
      assert.deepEqual(conditionsOf(includes[0] as Step), [
        `${flag}${suffix} | bool`,
      ]);
    }
  }
  for (const file of [INSTALL_FILE, UNDO_FILE]) {
    assert.doesNotMatch(
      JSON.stringify(await readSteps(file)),
      RUNTIME_FLAG,
      `${file} must reach the flag of its runtime only through spike_runtime, so one runtime never reads the flag of another`,
    );
  }
});

test("the checks of the archive files and the Kata marker run in check mode, change nothing and fail with a message that names the fix", async () => {
  const runtimes = await classesOf();
  const config = `${PREFIX}/share/defaults/kata-containers/runtime-rs`;
  assert.deepEqual(runtimes[0]?.config_keys, ["kernel", "image"]);
  assert.deepEqual(runtimes[1]?.config_keys, ["kernel"]);
  assert.deepEqual(runtimes[0]?.required_files, [
    `${config}/configuration-clh-runtime-rs.toml`,
    `${PREFIX}/bin/cloud-hypervisor`,
    `${PREFIX}/libexec/virtiofsd`,
  ]);
  assert.deepEqual(runtimes[1]?.required_files, [
    `${config}/configuration-dragonball.toml`,
  ]);
  const steps = await readSteps(INSTALL_FILE);
  const kata = steps.filter((step) => conditionsOf(step).includes(KATA));
  const marker = kata.find((step) => cmdOf(step).includes(".kore-version"));
  assert.equal(marker?.check_mode, false);
  assert.equal(marker?.changed_when, false);
  const asserts = kata.filter(
    (step) => moduleOf(step) === "ansible.builtin.assert",
  );
  assert.ok(
    asserts.length >= 3,
    "the Kata checks need an assert for the marker, for the files and for the files that the configuration names",
  );
  const markerAssert = asserts.find((step) =>
    String(assertOf(step).that).includes("agent_runner_spike_kata_marker"),
  );
  assert.ok(markerAssert, "one assert must compare the marker with the pin");
  assert.ok(marker && steps.indexOf(marker) < steps.indexOf(markerAssert));
  checkKataAsserts(asserts);
  checkReadsOnly(steps);
  assert.ok(steps.some((step) => JSON.stringify(step).includes("config_keys")));
  assert.ok(
    steps.some((step) =>
      JSON.stringify(step.loop ?? "").includes("required_files"),
    ),
  );
});

test("each drop-in names its runtime and its type and notifies the restart handler", async () => {
  const defaults = await readDefaults();
  const qemu = await renderTemplate(QEMU_DROPIN_TEMPLATE);
  const names: string[] = [];
  for (const runtime of await classesOf()) {
    for (const item of runtime.classes) {
      names.push(item.dropin);
      await checkDropin(runtime, item, qemu);
    }
  }
  assert.deepEqual(names, [
    "11-kata-clh-runtime-rs.toml",
    "12-kata-dragonball.toml",
    "13-runsc.toml",
    "14-runsc-kvm.toml",
  ]);
  assert.equal(defaults["agent_runner_spike_dropin_dir"], DROPIN_DIR);
  const steps = await readSteps(INSTALL_FILE);
  const template = steps.find(
    (step) => argsOf(step)["src"] === DROPIN_TEMPLATE,
  );
  assert.ok(
    template,
    "the install file needs one template task of the drop-in",
  );
  assert.equal(template.notify, RESTART_HANDLER);
  assert.equal(template.loop, "{{ spike_runtime.classes }}");
  for (const runtime of await classesOf()) {
    const dests = await expand(template, runtime, "dest");
    assert.deepEqual(
      dests,
      runtime.classes.map((item) => `${DROPIN_DIR}/${item.dropin}`),
    );
    assert.ok(
      dests.every((dest) => !dest.includes("/10-kata-qemu-runtime-rs")),
    );
  }
  const folder = steps.find(
    (step) => argsOf(step)["path"] === "{{ agent_runner_spike_dropin_dir }}",
  );
  assert.ok(folder && steps.indexOf(folder) < steps.indexOf(template));
});
