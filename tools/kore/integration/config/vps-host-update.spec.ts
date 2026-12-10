import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, flagEntry, loadRepository } from "../../src/config/index.js";
import { vpsAppliedFlags } from "./flag-manifest-support.js";

const flag = "host-update-shadow";
const flagOff = "not kore_host_update_shadow_flag | bool";

async function readHost(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, "infra/hosts/vps", path), "utf8");
}

function tasksOf(text: string): string[] {
  return text
    .split(/^- name: /m)
    .slice(1)
    .map((block) => `- name: ${block}`);
}

function headline(task: string): string {
  return task.split("\n")[0] ?? task;
}

function taskNamed(tasks: string[], name: string): string {
  const found = tasks.find((task) => task.startsWith(`- name: ${name}\n`));
  assert.ok(found, `task "${name}" exists`);
  return found;
}

const installing =
  /state: present|get_url|unarchive|ansible\.builtin\.(copy|template|apt|package)\b/;

test("the catalog declares host-update-shadow as a vps feature flag and no other environment", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["vps"]);
});

test("the vps overlay keeps host-update-shadow off", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.[flag], false);
});

test("host-update-shadow is one of the vps applied flags the flag manifest asserts", () => {
  assert.ok(vpsAppliedFlags.includes(flag));
});

test("the host-update role is the last role of the kore-vps play and runs with no when", async () => {
  const site = await readHost("site.yaml");
  assert.match(
    site,
    /^ {4}- openbao\n {4}- host-update\n\n- name: Converge the agents VM$/m,
  );
  assert.doesNotMatch(site, /- host-update\n {6}when:/);
});

test("the playbook reads host-update-shadow from the vps overlay as kore_host_update_shadow_flag", async () => {
  const site = await readHost("site.yaml");
  assert.match(
    site,
    /kore_host_update_shadow_flag: >-\n\s+\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/vps\/environment\.yaml'\)\n\s+\| from_yaml\)\.features\['host-update-shadow'\] \| default\(false\) \}\}/,
  );
});

test("the defaults name each path, unit and user the role creates, so the install and the removal read one copy", async () => {
  const defaults = await readHost("roles/host-update/defaults/main.yaml");
  for (const line of [
    /^host_update_unit_dir: \/etc\/systemd\/system$/m,
    /^host_update_timer_unit: kore-host-update-shadow\.timer$/m,
    /^host_update_service_unit: kore-host-update-shadow\.service$/m,
    /^host_update_config_dir: \/etc\/kore-host-update$/m,
    /^host_update_install_dir: \/opt\/kore-host-update$/m,
    /^host_update_state_dir: \/var\/lib\/kore-host-update$/m,
    /^host_update_user: kore-update$/m,
    /^host_update_group: kore-update$/m,
  ]) {
    assert.match(defaults, line);
  }
});

test("with the flag off, the host-update role installs nothing", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  assert.ok(tasks.length > 0);
  for (const task of tasks) {
    assert.doesNotMatch(task, installing, headline(task));
  }
});

test("with the flag off, the role removes each timer, service, unit file, directory and user it names, in the order the decision gives", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const order = [
    "Stop and disable the shadow timer",
    "Stop the shadow service",
    "Remove the shadow unit files",
    "Reload systemd after removing the shadow units",
    "Remove the host-update config directory",
    "Remove the host-update install directory",
    "Remove the host-update state directory",
    "Remove the host-update user",
    "Remove the host-update group",
  ];
  const positions = order.map((name) =>
    tasks.findIndex((task) => task.startsWith(`- name: ${name}\n`)),
  );
  for (const [index, position] of positions.entries()) {
    assert.ok(position >= 0, `task "${order[index] ?? ""}" exists`);
  }
  assert.deepEqual(
    [...positions].sort((a, b) => a - b),
    positions,
  );
});

test("each removal task names the unit, path or user variable of the item it removes", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const names: Record<string, string[]> = {
    "Stop and disable the shadow timer": ["host_update_timer_unit"],
    "Stop the shadow service": ["host_update_service_unit"],
    "Remove the shadow unit files": [
      "host_update_unit_dir",
      "host_update_timer_unit",
      "host_update_service_unit",
    ],
    "Remove the host-update config directory": ["host_update_config_dir"],
    "Remove the host-update install directory": ["host_update_install_dir"],
    "Remove the host-update state directory": ["host_update_state_dir"],
    "Remove the host-update user": ["host_update_user"],
    "Remove the host-update group": ["host_update_group"],
  };
  for (const [name, variables] of Object.entries(names)) {
    const task = taskNamed(tasks, name);
    for (const variable of variables) {
      assert.ok(task.includes(`{{ ${variable} }}`), `${name} uses ${variable}`);
    }
  }
});

test("every task that changes the host runs only while the flag is off", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const changing = tasks.filter((task) =>
    /state: (absent|stopped)|daemon_reload: true/.test(task),
  );
  assert.ok(changing.length > 0);
  for (const task of changing) {
    assert.ok(task.includes(`when: ${flagOff}`), headline(task));
  }
});

test("a unit is stopped only when its unit file exists, so a host that never had the role is left as it is", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const timer = taskNamed(tasks, "Stop and disable the shadow timer");
  const service = taskNamed(tasks, "Stop the shadow service");
  assert.match(timer, /when: .*stat\.exists/);
  assert.match(service, /when: .*stat\.exists/);
});

test("the task that removes the applied record reports no change, so vps-check and vps-apply count none", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const removal = taskNamed(tasks, "Remove the host-update config directory");
  assert.match(removal, /changed_when: false/);
});

test("the removal never removes the git package", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  for (const task of tasks) {
    assert.doesNotMatch(task, /name: git\b|ansible\.builtin\.(apt|package)/);
  }
});
