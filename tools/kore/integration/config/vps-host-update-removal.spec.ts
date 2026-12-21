import assert from "node:assert/strict";
import { test } from "vitest";
import {
  flagOff,
  headline,
  isFlagOffTask,
  readHost,
  taskNamed,
  tasksOf,
} from "./vps-host-update-support.js";

test("every stop, removal and reload runs only while the flag is off, except the applied record, which is removed only while it is on, and the reload after the shadow units are installed, which runs only while it is on", async () => {
  const tasks = tasksOf(await readHost("roles/host-update/tasks/main.yaml"));
  const changing = tasks.filter((task) =>
    /state: (absent|stopped)|daemon_reload: true/.test(task),
  );
  assert.ok(changing.length > 0);
  for (const task of changing) {
    if (
      task.includes("/applied") ||
      task.startsWith(
        "- name: Reload systemd after installing the shadow units\n",
      )
    ) {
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

test("the task that removes the applied record reports no change, so the host check and the apply count none", async () => {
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
