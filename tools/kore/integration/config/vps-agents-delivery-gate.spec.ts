import assert from "node:assert/strict";
import { test } from "vitest";
import {
  MAIN_DECISION,
  MAIN_TRIAGE,
  readRoot,
  render,
  role,
} from "./vps-agents-delivery-support.js";

test("the converge start checks for the clone first and fails with the clone message, not a timeout", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  const check = tasks.indexOf(
    'path: "/home/{{ agents_user }}/development/corekraft/kore/.git"',
  );
  const refuse = tasks.indexOf("ansible.builtin.fail:");
  const start = tasks.indexOf(
    "- name: Start the kore-delivery terminal at converge",
  );

  assert.ok(check > 0, "the role stats the repository's .git");
  assert.ok(refuse > check, "it fails after the stat");
  assert.ok(start > refuse, "the start runs after the refusal");
  assert.match(
    tasks,
    /msg: >-\n {6}The repository is not cloned at .*\n {6}has no working directory\. Clone corekraft\/kore there and rerun the agents role\.\n {2}when: agents_delivery_enabled and not agents_repo\.stat\.exists/,
  );
});

test("with the flag off, the timer units render main's text exactly; with it on, they require the delivery unit and never start the core themselves", async () => {
  const triage = await readRoot(`${role}/templates/kore-triage.service.j2`);
  const decision = await readRoot(
    `${role}/templates/kore-decision-schedule.service.j2`,
  );

  assert.equal(render(triage, false), MAIN_TRIAGE);
  assert.equal(render(decision, false), MAIN_DECISION);
  for (const unit of [triage, decision]) {
    const on = render(unit, true);
    assert.match(on, /^Requires=kore-delivery\.service$/m);
    assert.match(on, /^After=network-online\.target kore-delivery\.service$/m);
    assert.doesNotMatch(on, /^ExecStartPre=/m);
  }
});

test("every task that changes host behaviour for the delivery parent is gated on the flag", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const delivery = tasks
    .split("\n- name: ")
    .filter((block) =>
      /kore-delivery|kore repository/.test(block.split("\n")[0] ?? ""),
    );

  assert.equal(delivery.length, 10);
  for (const block of delivery) {
    assert.match(block, /^ {2}when: (not )?agents_delivery_enabled/m);
  }
});

test("a failed start reads the kore-delivery journal and fails with its last lines, not a bare timeout", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.match(tasks, /^ {2}block:$/m);
  assert.match(
    tasks,
    /rescue:[\s\S]*argv: \[journalctl, -u, kore-delivery\.service, -n, "20", --no-pager\]/,
  );
  assert.match(
    tasks,
    /msg: "kore-delivery\.service did not report ready\. Its last journal lines: \{\{ agents_delivery_journal\.stdout \}\}"/,
  );
});

test("turning the flag off after it was on stops, disables and removes what the flag installed", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.match(tasks, /enabled: false\n {4}state: stopped/);
  assert.match(tasks, /state: absent/);
  assert.match(tasks, /- \/etc\/systemd\/system\/kore-delivery\.service/);
  assert.match(
    tasks,
    /- "\/home\/\{\{ agents_user \}\}\/\.local\/bin\/kore-delivery"/,
  );
});

test("turning the flag off ends the terminal the role created, as the agents user, before it removes the script", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const script = await readRoot(`${role}/files/kore-delivery`);
  const stopUnit = tasks.indexOf(
    "- name: Stop and disable the kore-delivery unit",
  );
  const endTerminal = tasks.indexOf(
    "- name: End the kore-delivery terminal the role created",
  );
  const removeFiles = tasks.indexOf(
    "- name: Remove the kore-delivery unit and script",
  );

  assert.ok(stopUnit >= 0 && endTerminal > stopUnit, "the unit stops first");
  assert.ok(removeFiles > endTerminal, "the files go after the terminal ends");
  const endBlock = tasks.slice(endTerminal, removeFiles);
  assert.match(
    endBlock,
    /argv: \["\/home\/\{\{ agents_user \}\}\/\.local\/bin\/kore-delivery", stop\]/,
  );
  assert.match(endBlock, /become_user: "\{\{ agents_user \}\}"/);
  assert.match(
    endBlock,
    /when: not agents_delivery_enabled and \(agents_delivery_unit\.stat\.exists or agents_delivery_script\.stat\.exists\)/,
  );
  assert.match(script, /--label kore-delivery-owner=agents-role/);
  assert.match(script, /hc kill "\$id"/);
});

test("the flag is declared off in the local overlay, and the role reads it from there", async () => {
  const catalog = await readRoot("infra/catalog/flags.yaml");
  const overlay = await readRoot("infra/environments/local/environment.yaml");
  const defaults = await readRoot(`${role}/defaults/main.yaml`);

  assert.match(
    catalog,
    /\{\s*"name": "kore-delivery-parent",\s*"kind": "harness",\s*"applies": \["local"\]\s*\}/,
  );
  assert.match(overlay, /"kore-delivery-parent": false,/);
  assert.match(
    defaults,
    /agents_local_environment: .*environments\/local\/environment\.yaml/,
  );
  assert.match(
    defaults,
    /agents_delivery_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['kore-delivery-parent'\] \| default\(false\) \}\}"/,
  );
});

test("the delivery parent stays off on the agent runner, since its inventory sets agents_loop_host to false", async () => {
  const inventory = await readRoot("infra/hosts/vps/inventory.yaml");
  const runner = inventory
    .split("    kore-agent-runner:\n")[1]
    ?.split(/\n {4}\S/)[0];

  assert.ok(runner, "the inventory has a kore-agent-runner entry");
  assert.match(runner, /^ {6}agents_loop_host: false$/m);
});
