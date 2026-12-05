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
  const start = tasks.indexOf("name: kore-delivery.service\n");

  assert.ok(check > 0, "the role stats the repository's .git");
  assert.ok(refuse > check, "it fails after the stat");
  assert.ok(start > refuse, "the start runs after the refusal");
  assert.match(
    tasks,
    /msg: "The repository is not cloned at .*Clone corekraft\/kore there and rerun the agents role\."\n {2}when: agents_delivery_enabled and not agents_repo\.stat\.exists/,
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

  assert.equal(delivery.length, 5);
  for (const block of delivery) {
    assert.match(block, /^ {2}when: agents_delivery_enabled/m);
  }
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
    /agents_delivery_enabled: "\{\{ agents_local_environment\.features\['kore-delivery-parent'\] \| default\(false\) \}\}"/,
  );
});
