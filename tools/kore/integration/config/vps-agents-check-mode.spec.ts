import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "vitest";

const HOSTS = new URL("../../../../infra/hosts/vps/roles/", import.meta.url);

const STARTED_UNITS = [
  ["agents", "kore-delivery.service"],
  ["agents", "kore-ledger-copy.timer"],
  ["agents", "kore-scorecard.timer"],
  ["agents-housekeeping", "kore-worktree-prune.timer"],
] as const;

function startTask(role: string, unit: string): string {
  const tasks = readFileSync(new URL(`${role}/tasks/main.yaml`, HOSTS), "utf8");
  const found = tasks
    .split(/^\s*- name: /m)
    .find(
      (block) =>
        block.includes(`name: ${unit}\n`) && block.includes("state: started"),
    );
  assert.ok(found, `no task in ${role} starts ${unit}`);
  return found;
}

test("a dry run of a first install gets past each unit it has not written yet", () => {
  for (const [role, unit] of STARTED_UNITS) {
    assert.match(
      startTask(role, unit),
      /^\s+ignore_errors: "\{\{ ansible_check_mode \}\}"$/m,
      unit,
    );
  }
});
