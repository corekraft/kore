import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "../../src/config/index.js";

export const HOST_DIR = "infra/hosts/vps";
export const PLAYBOOK = `${HOST_DIR}/reboot.yaml`;

export async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

export type Task = { name: string; text: string };

export function tasksIn(playbook: string): Task[] {
  const section = playbook.split("\n  tasks:\n")[1];
  assert.ok(section, "the play declares its tasks");
  const dedented = section
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  return ("\n" + dedented)
    .split("\n- name: ")
    .slice(1)
    .map((chunk) => {
      const [name = "", ...body] = chunk.split("\n");
      return { name, text: body.join("\n") };
    });
}

export function taskNamed(tasks: Task[], name: string): string {
  const task = tasks.find((candidate) => candidate.name === name);
  assert.ok(task, `task "${name}" exists`);
  return task.text;
}
