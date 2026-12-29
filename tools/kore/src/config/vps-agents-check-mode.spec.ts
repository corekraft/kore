import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";

const ROLES = new URL("../../../../infra/hosts/vps/roles/", import.meta.url);

interface UnitStep {
  readonly role: string;
  readonly task: string;
  readonly unit: string;
  readonly block: string;
  readonly installRegisters: readonly string[];
}

function taskBlocks(role: string): string[] {
  const path = new URL(`${role}/tasks/main.yaml`, ROLES);
  return readFileSync(path, "utf8")
    .split(/^\s*- name: /m)
    .slice(1);
}

function loopItems(block: string): string[] {
  const loop = block.split(/^\s+loop:\n/m)[1] ?? "";
  return [...loop.matchAll(/^\s+- (\S+)$/gm)].map((match) => match[1] ?? "");
}

function unitsWrittenBy(block: string): string[] {
  const dest = block.match(/^\s+dest: "?([^"\n]+?)"?$/m)?.[1];
  if (dest === undefined || !dest.includes("/")) {
    return [];
  }
  const leaf = dest.slice(dest.lastIndexOf("/") + 1);
  return leaf === "{{ item }}" ? loopItems(block) : [leaf];
}

function registerOf(block: string): string | undefined {
  return block.match(/^\s+register: (\S+)$/m)?.[1];
}

function unitStepsOf(role: string): UnitStep[] {
  const blocks = taskBlocks(role);
  const installRegisters = new Map<string, string[]>();
  for (const block of blocks) {
    const register = registerOf(block);
    for (const unit of unitsWrittenBy(block)) {
      const known = installRegisters.get(unit) ?? [];
      installRegisters.set(
        unit,
        register === undefined ? known : [...known, register],
      );
    }
  }
  return blocks
    .filter((block) => block.includes("ansible.builtin.systemd_service:"))
    .filter((block) => /^\s+state: /m.test(block))
    .flatMap((block) => {
      const unit = block.match(/^\s+name: "?([^"\n]+?)"?$/m)?.[1];
      if (unit === undefined || !installRegisters.has(unit)) {
        return [];
      }
      return [
        {
          role,
          task: block.split("\n")[0] ?? "",
          unit,
          block,
          installRegisters: installRegisters.get(unit) ?? [],
        },
      ];
    });
}

function everyUnitStep(): UnitStep[] {
  return readdirSync(ROLES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => unitStepsOf(entry.name));
}

function guardedRegisters(when: string): string[] {
  return [
    ...when.matchAll(/not \(ansible_check_mode and (\w+)\.changed\)/g),
  ].map((match) => match[1] ?? "");
}

test("the scan finds the steps that start or stop a unit a role writes", () => {
  const found = everyUnitStep().map((step) => step.unit);
  for (const sentinel of [
    "kore-delivery.service",
    "kore-decision-schedule.timer",
    "kore-triage.timer",
    "kore-ledger-copy.timer",
    "kore-scorecard.timer",
    "kore-worktree-prune.timer",
    "kore-vm-cpu-weight.timer",
  ]) {
    assert.ok(found.includes(sentinel), `the scan missed ${sentinel}`);
  }
});

test("a step on a unit a role writes never hides its errors", () => {
  for (const step of everyUnitStep()) {
    assert.doesNotMatch(
      step.block,
      /^\s+ignore_errors:/m,
      `${step.role}: "${step.task}" ignores errors, so a mistyped unit name passes a dry run. Remove ignore_errors and add: when: not (ansible_check_mode and <register of the task that writes ${step.unit}>.changed)`,
    );
  }
});

test("a dry run skips a step on a unit that is not written yet and keeps it for a unit that exists", () => {
  for (const step of everyUnitStep()) {
    const when = step.block.match(/^\s+when: (.+)$/m)?.[1] ?? "";
    const skipsNewUnit = guardedRegisters(when).some((register) =>
      step.installRegisters.includes(register),
    );
    const actsOnExistingUnit = /\.stat\.exists\b/.test(when);
    const skipsDryRun = /\bnot ansible_check_mode\b/.test(when);
    assert.ok(
      skipsNewUnit || actsOnExistingUnit || skipsDryRun,
      `${step.role}: "${step.task}" acts on ${step.unit} with no check-mode guard, so a dry run of a host without the unit stops there. Register the task that writes ${step.unit} and add: when: not (ansible_check_mode and <register>.changed)`,
    );
  }
});
