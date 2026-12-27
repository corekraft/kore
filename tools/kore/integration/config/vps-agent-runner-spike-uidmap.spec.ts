import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  argsOf,
  conditionsOf,
  MAIN_FILE,
  moduleOf,
  readSteps,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

const FLAG = "agent_runner_spike_uidmap";
const REMOVE = "agent_runner_spike_uidmap_remove";
const VERSION = "agent_runner_spike_uidmap_version";

const uidmapSteps = async () =>
  (await readSteps(MAIN_FILE)).filter(
    (step) =>
      moduleOf(step) === "ansible.builtin.apt" &&
      String(argsOf(step)["name"]).startsWith("uidmap"),
  );

test("uidmap is neither installed nor removed with the default flags", async () => {
  const defaults = await readDefaults();

  assert.equal(defaults[FLAG], false);
  assert.equal(defaults[REMOVE], false);
});

test("the version of uidmap is the pinned Debian trixie build", async () => {
  const defaults = await readDefaults();

  assert.equal(defaults[VERSION], "1:4.17.5-0+deb13u1");
});

test("the install flag alone installs the pinned version, with no recommended package", async () => {
  const [, install] = await uidmapSteps();

  assert.ok(install, `${MAIN_FILE} needs a step that installs uidmap`);
  assert.deepEqual(conditionsOf(install), [`${FLAG} | bool`]);
  assert.deepEqual(argsOf(install), {
    name: `uidmap={{ ${VERSION} }}`,
    state: "present",
    install_recommends: false,
    update_cache: true,
    allow_change_held_packages: true,
  });
});

test("the removal flag removes uidmap, and only while the install flag is false", async () => {
  const [remove] = await uidmapSteps();

  assert.ok(remove, `${MAIN_FILE} needs a step that removes uidmap`);
  assert.deepEqual(conditionsOf(remove), [
    `${REMOVE} | bool`,
    `not (${FLAG} | bool)`,
  ]);
  assert.deepEqual(argsOf(remove), {
    name: "uidmap",
    state: "absent",
    allow_change_held_packages: true,
  });
});

test("uidmap is held, so an unattended upgrade does not replace the pinned version", async () => {
  const hold = (await readSteps(MAIN_FILE)).find(
    (step) =>
      moduleOf(step) === "ansible.builtin.dpkg_selections" &&
      argsOf(step)["name"] === "uidmap",
  );

  assert.ok(hold, `${MAIN_FILE} needs a step that holds uidmap`);
  assert.deepEqual(argsOf(hold), { name: "uidmap", selection: "hold" });
  assert.deepEqual(conditionsOf(hold), [
    `${FLAG} | bool`,
    "not (ansible_check_mode and spike_uidmap_package.changed)",
  ]);
});

test("both flags together are refused with the flag to change", async () => {
  const role = join(await findRoot(), "infra/hosts/vps/roles");
  const vars = JSON.stringify({ [FLAG]: true, [REMOVE]: true });
  const run = await promisify(execFile)(
    "ansible",
    [
      "localhost",
      "-c",
      "local",
      "-m",
      "include_role",
      "-a",
      "name=agent-runner-spike",
      "-e",
      vars,
    ],
    { env: { ...process.env, ANSIBLE_ROLES_PATH: role } },
  ).then(
    ({ stdout }) => ({ code: 0, output: stdout }),
    (error: { code: number; stdout: string }) => ({
      code: error.code,
      output: error.stdout,
    }),
  );

  assert.notEqual(run.code, 0, run.output);
  assert.match(run.output, /agent_runner_spike_uidmap_remove to false/);
});

test("the refusal of both flags comes before both steps that touch the package", async () => {
  const steps = await readSteps(MAIN_FILE);
  const refusal = steps.findIndex(
    (step) =>
      moduleOf(step) === "ansible.builtin.assert" &&
      conditionsOf(step).includes(`${REMOVE} | bool`),
  );
  const [remove, install] = await uidmapSteps();

  assert.ok(refusal >= 0, `${MAIN_FILE} needs a refusal of both flags`);
  for (const step of [remove, install]) {
    assert.ok(
      steps.findIndex((each) => each.name === step?.name) > refusal,
      `${MAIN_FILE} must refuse both flags before "${step?.name}"`,
    );
  }
});
