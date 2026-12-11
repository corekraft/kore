import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "../../src/config/index.js";

export const flagOff = "not kore_host_update_shadow_flag | bool";

export async function readHost(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, "infra/hosts/vps", path), "utf8");
}

export function isFlagOffTask(task: string): boolean {
  return task.includes(`when: ${flagOff}`);
}

export function tasksOf(text: string): string[] {
  return text
    .split(/^- name: /m)
    .slice(1)
    .map((block) => `- name: ${block}`);
}

export function headline(task: string): string {
  return task.split("\n")[0] ?? task;
}

export function taskNamed(tasks: string[], name: string): string {
  const found = tasks.find((task) => task.startsWith(`- name: ${name}\n`));
  assert.ok(found, `task "${name}" exists`);
  return found;
}
