import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const role = "infra/hosts/vps/roles/agents";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

test("the role installs the triage units and enables their timer on the loop host only", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.match(tasks, /dest: \/etc\/systemd\/system\/kore-triage\.service$/m);
  assert.match(tasks, /dest: \/etc\/systemd\/system\/kore-triage\.timer$/m);
  assert.match(
    tasks,
    /name: kore-triage\.timer\n {4}daemon_reload: true\n {4}enabled: "\{\{ agents_loop_host \}\}"\n {4}state: "\{\{ 'started' if agents_loop_host else 'stopped' \}\}"/,
  );
});

test("the agent runner keeps its triage timer stopped, since its inventory sets agents_loop_host to false", async () => {
  const inventory = await readRoot("infra/hosts/vps/inventory.yaml");
  const runner = inventory
    .split("    kore-agent-runner:\n")[1]
    ?.split(/\n {4}\S/)[0];

  assert.ok(runner, "the inventory has a kore-agent-runner entry");
  assert.match(runner, /^ {6}agents_loop_host: false$/m);
});

test("the timer fires hourly and the service runs triage run once, as the agent", async () => {
  const timer = await readRoot(`${role}/files/kore-triage.timer`);
  const unit = await readRoot(`${role}/templates/kore-triage.service.j2`);

  assert.match(timer, /^OnCalendar=hourly$/m);
  assert.match(timer, /^Unit=kore-triage\.service$/m);
  assert.match(unit, /^Type=oneshot$/m);
  assert.match(unit, /^Environment=KORE_ROLE=triage$/m);
  assert.match(unit, /^Environment=KORE_AGENT=triage-timer$/m);
  assert.match(unit, /^User=\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^ExecStart=\/usr\/bin\/env node skills\/bin\/harness\.mjs triage run$/m,
  );
});
