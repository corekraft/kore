import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

// Docs: docs/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md
// The lane protocol these files serve: docs/agents/lanes.md (#2371).

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, name);
  // Drop the blank line and comment that introduce the next task.
  return block.replace(/(?:\n#[^\n]*|\n)+$/, "\n");
}

const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";
const filesDir = "infra/hosts/vps/roles/agents/files";

test("the agent's lanes directory is created and owned by the agent", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Create the agent's lanes directory"),
    [
      "  ansible.builtin.file:",
      '    path: "/home/{{ agents_user }}/lanes"',
      "    state: directory",
      '    owner: "{{ agents_user }}"',
      '    group: "{{ agents_user }}"',
      '    mode: "0755"',
      "",
    ].join("\n"),
  );
});

test("the lanes' spaces directory is created and owned by the agent, and the role manages no file inside it", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Create the lanes' spaces directory"),
    [
      "  ansible.builtin.file:",
      '    path: "/home/{{ agents_user }}/lanes/spaces"',
      "    state: directory",
      '    owner: "{{ agents_user }}"',
      '    group: "{{ agents_user }}"',
      '    mode: "0755"',
      "",
    ].join("\n"),
  );
});

test("relaunch.sh is installed from the role's files into the lanes directory, executable by the agent", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Install the lanes' relaunch script"),
    [
      "  ansible.builtin.copy:",
      "    src: relaunch.sh",
      '    dest: "/home/{{ agents_user }}/lanes/relaunch.sh"',
      '    owner: "{{ agents_user }}"',
      '    group: "{{ agents_user }}"',
      '    mode: "0755"',
      "",
    ].join("\n"),
  );
});

test("the lanes-sync wrapper is installed into the lanes directory, executable by the agent", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Install the lanes-sync wrapper"),
    [
      "  ansible.builtin.copy:",
      "    src: lanes-sync",
      '    dest: "/home/{{ agents_user }}/lanes/lanes-sync"',
      '    owner: "{{ agents_user }}"',
      '    group: "{{ agents_user }}"',
      '    mode: "0755"',
      "",
    ].join("\n"),
  );
});

test("the lanes-sync wrapper runs the harness's lanes sync from the agent's checkout, against the lanes database", async () => {
  assert.equal(
    await readRoot(`${filesDir}/lanes-sync`),
    [
      "#!/usr/bin/env bash",
      "# Mirrors GitHub's open issues and PRs into the lanes' bd database. It replaces",
      "# bd-sync.py: the harness's `lanes sync`, run from the agent's checkout. Flags",
      "# pass through, so --dry-run and --json work as they do in the harness.",
      "set -euo pipefail",
      'export BEADS_DIR="$HOME/lanes/beads/.beads"',
      'cd "$HOME/development/corekraft/kore"',
      'exec node skills/bin/harness.mjs lanes sync "$@"',
      "",
    ].join("\n"),
  );
});

test("relaunch.sh is shipped in the role's files as the lanes' script, starting with its shebang and launching the lane through hc", async () => {
  const relaunch = await readRoot(`${filesDir}/relaunch.sh`);
  assert.ok(relaunch.startsWith("#!/usr/bin/env bash\n"));
  assert.match(
    relaunch,
    /^env -u HC_TERMINAL_ID hc run --bg --outlive-parent /m,
  );
});

test("every file the lanes tasks copy exists in the role's files", async () => {
  const root = await findRoot();
  for (const name of ["relaunch.sh", "lanes-sync"]) {
    await access(join(root, filesDir, name));
  }
});

test("the lanes directory is created before the spaces directory and the files copied into it", async () => {
  const tasks = await readRoot(tasksPath);
  const lanes = tasks.indexOf("- name: Create the agent's lanes directory\n");
  const spaces = tasks.indexOf("- name: Create the lanes' spaces directory\n");
  const relaunch = tasks.indexOf(
    "- name: Install the lanes' relaunch script\n",
  );
  const wrapper = tasks.indexOf("- name: Install the lanes-sync wrapper\n");
  assert.ok(
    lanes >= 0 && spaces > lanes && relaunch > lanes && wrapper > lanes,
  );
});

test("the lanes tasks run no command, so a rerun on a converged host changes nothing", async () => {
  const tasks = await readRoot(tasksPath);
  const start = tasks.indexOf("- name: Create the agent's lanes directory\n");
  assert.ok(start >= 0, "the lanes tasks exist");
  assert.doesNotMatch(tasks.slice(start), /ansible\.builtin\.(command|shell)/);
});

test("the role does not remove bd-sync.py, which the cutover retires", async () => {
  const tasks = await readRoot(tasksPath);
  assert.doesNotMatch(tasks, /bd-sync/);
});
