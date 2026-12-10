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

async function readRoleDefaults(role: string): Promise<string> {
  const root = await findRoot();
  return readFile(
    join(root, "infra/hosts/vps/roles", role, "defaults/main.yaml"),
    "utf8",
  );
}

function taskFieldValues(task: string, field: "path" | "dest"): string[] {
  return [
    ...task.matchAll(new RegExp(`^ +${field}: "?([^"\\n]+)"?$`, "gm")),
  ].map((match) => match[1] ?? "");
}

function isFlagOffTask(task: string): boolean {
  return task.includes(`when: ${flagOff}`);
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

const statRead = /ansible\.builtin\.stat:/;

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
  const tasks = tasksOf(
    await readHost("roles/host-update/tasks/main.yaml"),
  ).filter(isFlagOffTask);
  assert.ok(tasks.length > 0);
  for (const task of tasks) {
    assert.doesNotMatch(task, installing, headline(task));
  }
});

test("each task that installs runs only while the flag is on", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const installs = tasks.filter(
    (task) => !isFlagOffTask(task) && !statRead.test(task),
  );
  assert.ok(installs.length > 0);
  for (const task of installs) {
    assert.match(
      task,
      /when: kore_host_update_shadow_flag \| bool/,
      headline(task),
    );
  }
});

test("the install path installs git with state present", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const git = taskNamed(tasks, "Install git for the host-update checkout");
  assert.match(git, /name: git\n/);
  assert.match(git, /state: present/);
  assert.match(git, /when: kore_host_update_shadow_flag \| bool/);
});

test("the install path pins Node by the version of the agents role and checks its archive", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const download = taskNamed(tasks, "Download the pinned Node archive");
  assert.match(download, /ansible\.builtin\.get_url/);
  assert.match(
    download,
    /checksum: "sha256:\{\{ host_update_node_sha256\[agents_tools\.node\] \}\}"/,
  );
  const unpack = taskNamed(tasks, "Unpack the pinned Node archive");
  assert.match(unpack, /ansible\.builtin\.unarchive/);
});

test("the Node checksum map has a sha256 for the Node version the agents role pins", async () => {
  const agents = await readRoleDefaults("agents");
  const version = agents.match(/^ {2}node: "([^"]+)"$/m)?.[1];
  assert.ok(version, "the agents role pins agents_tools.node");
  const defaults = await readRoleDefaults("host-update");
  const block = defaults.match(
    /^host_update_node_sha256:\n((?: {2}.*\n?)+)/m,
  )?.[1];
  assert.ok(block, "the host-update role has the host_update_node_sha256 map");
  const sums: Record<string, string> = Object.fromEntries(
    [...block.matchAll(/^ {2}"([^"]+)": "([^"]+)"$/gm)].map((match) => [
      match[1] ?? "",
      match[2] ?? "",
    ]),
  );
  assert.match(
    sums[version] ?? "",
    /^[0-9a-f]{64}$/,
    `host_update_node_sha256 has a sha256 for Node ${version}`,
  );
});

test("the kore-update user is a system user with the nologin shell and no groups", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const user = taskNamed(tasks, "Add the host-update user");
  assert.match(user, /shell: \/usr\/sbin\/nologin/);
  assert.match(user, /system: true/);
  assert.doesNotMatch(user, /groups:|sudo/);
});

test("the folder and the applied record are readable by each user, owned by root", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const folder = taskNamed(tasks, "Create the host-update config directory");
  assert.match(folder, /mode: "0755"/);
  assert.match(folder, /owner: root/);
  const applied = taskNamed(tasks, "Record the applied commit of the checkout");
  assert.match(applied, /mode: "0644"/);
  assert.match(applied, /owner: root/);
  assert.match(applied, /dest: "\{\{ host_update_config_dir \}\}\/applied"/);
});

test("the applied record is written only when the checkout is clean and its commit is on origin/main", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const write = taskNamed(tasks, "Record the applied commit of the checkout");
  assert.match(write, /host_update_status\.stdout == ""/);
  assert.match(write, /host_update_ancestor\.rc == 0/);
  const remove = taskNamed(
    tasks,
    "Remove the applied record of a checkout that is not clean or not on origin/main",
  );
  assert.match(remove, /state: absent/);
  assert.match(remove, /host_update_status\.stdout != ""/);
  assert.match(remove, /host_update_ancestor\.rc != 0/);
});

test("the checkout reads run on the controller in check mode and report no change", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  for (const name of [
    "Read the commit of the checkout",
    "Read the clean state of the checkout",
    "Read whether the commit of the checkout is on origin/main",
  ]) {
    const task = taskNamed(tasks, name);
    assert.match(task, /delegate_to: localhost/, name);
    assert.match(task, /become: false/, name);
    assert.match(task, /check_mode: false/, name);
    assert.match(task, /changed_when: false/, name);
  }
});

test("the task that writes or removes the applied record reports no change", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  for (const name of [
    "Record the applied commit of the checkout",
    "Remove the applied record of a checkout that is not clean or not on origin/main",
  ]) {
    assert.match(taskNamed(tasks, name), /changed_when: false/, name);
  }
});

test("no task writes a path outside the config, install, state and unit paths of the role", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const allowed =
    /^\{\{ host_update_(config|install|state|unit)_dir \}\}(\/|$)/;
  for (const task of tasks) {
    for (const value of [
      ...taskFieldValues(task, "path"),
      ...taskFieldValues(task, "dest"),
    ]) {
      assert.match(value, allowed, `${headline(task)} writes ${value}`);
    }
  }
});

test("every stop, removal and reload runs only while the flag is off, except the applied record, which is removed only while it is on", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const changing = tasks.filter((task) =>
    /state: (absent|stopped)|daemon_reload: true/.test(task),
  );
  assert.ok(changing.length > 0);
  for (const task of changing) {
    if (task.includes("/applied")) {
      assert.match(
        task,
        /when: kore_host_update_shadow_flag \| bool/,
        headline(task),
      );
    } else {
      assert.ok(task.includes(`when: ${flagOff}`), headline(task));
    }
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
  const tasks = tasksOf(
    await readHost("roles/host-update/tasks/main.yaml"),
  ).filter(isFlagOffTask);
  assert.ok(tasks.length > 0);
  for (const task of tasks) {
    assert.doesNotMatch(task, /name: git\b|ansible\.builtin\.(apt|package)/);
  }
});
