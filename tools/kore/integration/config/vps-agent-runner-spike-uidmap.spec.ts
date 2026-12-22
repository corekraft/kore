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
  });
});

test("the removal flag removes uidmap, and only while the install flag is false", async () => {
  const [remove] = await uidmapSteps();

  assert.ok(remove, `${MAIN_FILE} needs a step that removes uidmap`);
  assert.deepEqual(conditionsOf(remove), [
    `${REMOVE} | bool`,
    `not (${FLAG} | bool)`,
  ]);
  assert.deepEqual(argsOf(remove), { name: "uidmap", state: "absent" });
});

test("both flags together are refused with the flag to change, before the package is touched", async () => {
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
  assert.doesNotMatch(run.output, /uidmap from the host|pinned uidmap/);
});
