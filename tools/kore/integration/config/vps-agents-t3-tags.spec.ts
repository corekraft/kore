import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";
const taggedTaskNames = [
  "Create the agent account without sudo",
  "Read the installed t3 version",
  "Download the pinned t3",
  "Create the agent's t3 directory",
  "Create the t3 runtime versions directory",
  "Unpack the pinned t3 into its runtime version directory",
  "Write the t3 install-complete marker",
  "Point the t3 launcher at the pinned runtime",
  "Install the t3 user service",
];

type Task = {
  name?: string;
  tags?: unknown;
  block?: unknown;
};

function tagsOf(task: Task): string[] {
  if (typeof task.tags === "string") {
    return [task.tags];
  }
  if (!Array.isArray(task.tags)) {
    return [];
  }
  return task.tags.filter((tag): tag is string => typeof tag === "string");
}

function allTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    if (item === null || typeof item !== "object") {
      return [];
    }
    const task = item as Task;
    return [task, ...allTasks(task.block)];
  });
}

test("exactly the nine t3 tasks carry the t3-code tag", async () => {
  const root = await findRoot();
  const parsed = parse(await readFile(join(root, tasksPath), "utf8"));
  const tagged = allTasks(parsed)
    .filter((task) => tagsOf(task).includes("t3-code"))
    .map((task) => task.name);
  assert.deepEqual(
    [...tagged].sort((a, b) => (a ?? "").localeCompare(b ?? "")),
    [...taggedTaskNames].sort((a, b) => a.localeCompare(b)),
  );
});
