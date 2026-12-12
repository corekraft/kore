import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, name);
  return block.replace(/(?:\n#[^\n]*|\n)+$/, "\n");
}

const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";
const templatesDir = "infra/hosts/vps/roles/agents/templates";
const filesDir = "infra/hosts/vps/roles/agents/files";

test("the decision schedule's service unit is rendered from a template into systemd, root-owned", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Install the decision schedule's service unit"),
    [
      "  ansible.builtin.template:",
      "    src: kore-decision-schedule.service.j2",
      "    dest: /etc/systemd/system/kore-decision-schedule.service",
      "    owner: root",
      "    group: root",
      '    mode: "0644"',
      "",
    ].join("\n"),
  );
});

test("the decision schedule's timer unit is copied into systemd, root-owned", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Install the decision schedule's timer unit"),
    [
      "  ansible.builtin.copy:",
      "    src: kore-decision-schedule.timer",
      "    dest: /etc/systemd/system/kore-decision-schedule.timer",
      "    owner: root",
      "    group: root",
      '    mode: "0644"',
      "  register: agents_decision_schedule_timer_install",
      "",
    ].join("\n"),
  );
});

test("the decision schedule's timer is enabled and started on the loop host only, after systemd reloads its units", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(
      tasks,
      "Run the decision schedule's timer hourly on the loop host only",
    ),
    [
      "  ansible.builtin.systemd_service:",
      "    name: kore-decision-schedule.timer",
      "    daemon_reload: true",
      '    enabled: "{{ agents_loop_host }}"',
      "    state: \"{{ 'started' if agents_loop_host else 'stopped' }}\"",
      "  when: not (ansible_check_mode and agents_decision_schedule_timer_install.changed)",
      "",
    ].join("\n"),
  );
});

test("the agent runner keeps its decision schedule timer stopped, since its inventory sets agents_loop_host to false", async () => {
  const inventory = await readRoot("infra/hosts/vps/inventory.yaml");
  const runner = inventory
    .split("    kore-agent-runner:\n")[1]
    ?.split(/\n {4}\S/)[0];
  assert.ok(runner, "the inventory has a kore-agent-runner entry");
  assert.match(runner, /^ {6}agents_loop_host: false$/m);
});

test("the timer fires hourly, catches up after downtime, and starts the service", async () => {
  const timer = await readRoot(`${filesDir}/kore-decision-schedule.timer`);
  assert.match(timer, /^OnCalendar=hourly$/m);
  assert.match(timer, /^Persistent=true$/m);
  assert.match(timer, /^Unit=kore-decision-schedule\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
});

test("the service runs decision schedule from the agent's checkout, as the agent, once per start", async () => {
  const unit = await readRoot(
    `${templatesDir}/kore-decision-schedule.service.j2`,
  );
  assert.match(unit, /^Type=oneshot$/m);
  assert.match(unit, /^TimeoutStartSec=50min$/m);
  assert.match(unit, /^User=\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^WorkingDirectory=\/home\/\{\{ agents_user \}\}\/development\/corekraft\/kore$/m,
  );
  assert.match(
    unit,
    /^ExecStart=\/usr\/bin\/env node skills\/bin\/harness\.mjs decision schedule$/m,
  );
});

test("the service names the agent's tools on its PATH, since a unit reads no .bashrc", async () => {
  const unit = await readRoot(
    `${templatesDir}/kore-decision-schedule.service.j2`,
  );
  assert.match(
    unit,
    /^Environment=PATH=\/home\/\{\{ agents_user \}\}\/\.local\/bin:\/home\/\{\{ agents_user \}\}\/\.local\/share\/mise\/shims:/m,
  );
  assert.match(unit, /^Environment=HOME=\/home\/\{\{ agents_user \}\}$/m);
});

test("the service names the schedule as its sender, so its comments are not signed as the main session", async () => {
  const unit = await readRoot(
    `${templatesDir}/kore-decision-schedule.service.j2`,
  );
  assert.match(unit, /^Environment=KORE_ROLE=decision-schedule$/m);
  assert.match(unit, /^Environment=KORE_AGENT=kore-decision-schedule$/m);
});
