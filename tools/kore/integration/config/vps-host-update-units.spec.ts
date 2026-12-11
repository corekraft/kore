import assert from "node:assert/strict";
import { test } from "vitest";
import {
  headline,
  isFlagOffTask,
  readHost,
  taskNamed,
  tasksOf,
} from "./vps-host-update-support.js";

const flagOn = /when: kore_host_update_shadow_flag \| bool/;

async function readTasks(): Promise<string[]> {
  return tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
}

async function readService(): Promise<string> {
  return readHost(
    "roles/host-update/templates/kore-host-update-shadow.service.j2",
  );
}

async function readTimer(): Promise<string> {
  return readHost(
    "roles/host-update/templates/kore-host-update-shadow.timer.j2",
  );
}

test("the shadow service runs as the kore-update user and group, never as root", async () => {
  const service = await readService();
  assert.match(service, /^User=\{\{ host_update_user \}\}$/m);
  assert.match(service, /^Group=\{\{ host_update_group \}\}$/m);
  assert.doesNotMatch(service, /^User=root$/m);
  assert.doesNotMatch(service, /^Group=root$/m);
});

test("the shadow service keeps no privileges and writes only its state folder", async () => {
  const service = await readService();
  assert.match(service, /^NoNewPrivileges=true$/m);
  assert.match(service, /^ProtectSystem=strict$/m);
  assert.match(service, /^StateDirectory=kore-host-update$/m);
});

test("the state folder the service creates is the one the role defaults name", async () => {
  const defaults = await readHost("roles/host-update/defaults/main.yaml");
  assert.match(
    defaults,
    /^host_update_state_dir: \/var\/lib\/kore-host-update$/m,
  );
});

test("the shadow service runs the updater from the install folder, never a file from the clone", async () => {
  const service = await readService();
  assert.match(
    service,
    /^ExecStart=\{\{ host_update_install_dir \}\}\/node-v\{\{ agents_tools\.node \}\}-linux-x64\/bin\/node \{\{ host_update_install_dir \}\}\/host-update\.mjs$/m,
  );
  assert.doesNotMatch(service, /playbook_dir|skills\/|\.claude/);
});

test("the shadow timer starts the shadow service and runs it every 15 minutes by default", async () => {
  const timer = await readTimer();
  assert.match(timer, /^Unit=\{\{ host_update_service_unit \}\}$/m);
  assert.match(timer, /^OnUnitActiveSec=\{\{ host_update_interval \}\}$/m);
  assert.match(timer, /^OnActiveSec=\{\{ host_update_interval \}\}$/m);
  const defaults = await readHost("roles/host-update/defaults/main.yaml");
  assert.match(defaults, /^host_update_interval: 15min$/m);
});

test("the shadow timer runs no file itself", async () => {
  const timer = await readTimer();
  assert.doesNotMatch(timer, /^ExecStart=/m);
});

test("the shadow units render only while the flag is on", async () => {
  const tasks = await readTasks();
  for (const name of [
    "Install the shadow service unit",
    "Install the shadow timer unit",
  ]) {
    const task = taskNamed(tasks, name);
    assert.ok(!isFlagOffTask(task), name);
    assert.match(task, flagOn, name);
  }
});

test("the shadow units are installed after the pinned Node version is read", async () => {
  const tasks = await readTasks();
  const pinned = tasks.findIndex((task) =>
    task.startsWith(
      "- name: Read the pinned tool versions of the agents role\n",
    ),
  );
  const service = tasks.findIndex((task) =>
    task.startsWith("- name: Install the shadow service unit\n"),
  );
  assert.ok(
    pinned >= 0,
    "the role reads agents_tools before it renders the service",
  );
  assert.ok(
    service > pinned,
    "the service unit comes after agents_tools is read",
  );
});

test("the shadow timer is enabled and started with the flag on", async () => {
  const tasks = await readTasks();
  const timer = taskNamed(tasks, "Enable and start the shadow timer");
  assert.match(timer, /ansible\.builtin\.systemd_service/, headline(timer));
  assert.match(timer, /name: "\{\{ host_update_timer_unit \}\}"/);
  assert.match(timer, /enabled: true/);
  assert.match(timer, /state: started/);
  assert.match(timer, flagOn);
});

test("systemd reloads after the shadow units are written and before the timer starts", async () => {
  const tasks = await readTasks();
  const order = [
    "Install the shadow service unit",
    "Install the shadow timer unit",
    "Reload systemd after installing the shadow units",
    "Enable and start the shadow timer",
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
  assert.match(taskNamed(tasks, order[2] ?? ""), /daemon_reload: true/);
});

test("the flag-off removal stops the same unit names the install renders", async () => {
  const tasks = await readTasks();
  const removal = tasks.filter(isFlagOffTask).join("\n");
  assert.match(removal, /host_update_timer_unit/);
  assert.match(removal, /host_update_service_unit/);
});
