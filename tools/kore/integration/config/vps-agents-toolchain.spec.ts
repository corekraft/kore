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
const defaultsPath = "infra/hosts/vps/roles/agents/defaults/main.yaml";

test("the agents role installs pipx from apt, so mise can install the pipx backend tools on the agent runner", async () => {
  const tasks = await readRoot(tasksPath);
  assert.match(
    taskBlock(tasks, "Install the agent runtime packages"),
    /^      - pipx$/m,
  );
});

test("the agent's global tools pin age and sops to the versions .mise.toml pins, so the agent's tools are the repository's", async () => {
  const defaults = await readRoot(defaultsPath);
  const mise = await readRoot(".mise.toml");
  assert.match(defaults, /^  age: "1\.3\.2"$/m);
  assert.match(defaults, /^  sops: "3\.13\.3"$/m);
  assert.match(mise, /^age = "1\.3\.2"$/m);
  assert.match(mise, /^sops = "3\.13\.3"$/m);
});

test("the agent's non-interactive PATH starts with the mise shims, so a plain ssh command finds the global age and sops", async () => {
  const tasks = await readRoot(tasksPath);
  const block = taskBlock(
    tasks,
    "Put the agent's tools on the non-interactive PATH",
  );
  assert.match(
    block,
    /^    line: 'export PATH="\$HOME\/\.local\/bin:\$HOME\/\.local\/share\/mise\/shims:\$PATH"'$/m,
  );
  assert.match(block, /^    insertbefore: BOF$/m);
});

test("the agent's age key directory is owned by the agent and private to it", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Create the agent's age key directory"),
    [
      "  ansible.builtin.file:",
      '    path: "/home/{{ agents_user }}/.config/sops/age"',
      "    state: directory",
      '    owner: "{{ agents_user }}"',
      '    group: "{{ agents_user }}"',
      '    mode: "0700"',
      "",
    ].join("\n"),
  );
});

test("the agent's age key is generated only when its file is absent, so a converge never replaces the key the agent already has", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Create the agent's age key when none exists"),
    [
      "  ansible.builtin.command:",
      "    argv:",
      "      - /usr/local/bin/mise",
      "      - exec",
      "      - --",
      "      - age-keygen",
      "      - -o",
      '      - "/home/{{ agents_user }}/.config/sops/age/keys.txt"',
      "  args:",
      '    chdir: "/home/{{ agents_user }}"',
      '    creates: "/home/{{ agents_user }}/.config/sops/age/keys.txt"',
      "  become: true",
      '  become_user: "{{ agents_user }}"',
      "",
    ].join("\n"),
  );
});

test("the agent's age key directory and key are made only after the agent's tools install, so the global age-keygen is on disk when they run", async () => {
  const tasks = await readRoot(tasksPath);
  const tools = tasks.indexOf("- name: Install the agent's tools\n");
  const directory = tasks.indexOf(
    "- name: Create the agent's age key directory\n",
  );
  const key = tasks.indexOf(
    "- name: Create the agent's age key when none exists\n",
  );
  assert.ok(tools >= 0, "Install the agent's tools");
  assert.ok(
    directory > tools,
    "the key directory comes after the tools install",
  );
  assert.ok(key > directory, "the key comes after its directory");
});

test("the agent runtime packages, pipx among them, install before the agent's tools, so mise finds pipx when it installs the pipx backend tools", async () => {
  const tasks = await readRoot(tasksPath);
  const packages = tasks.indexOf(
    "- name: Install the agent runtime packages\n",
  );
  const tools = tasks.indexOf("- name: Install the agent's tools\n");
  assert.ok(packages >= 0, "Install the agent runtime packages");
  assert.ok(
    tools > packages,
    "the packages install comes before the tools install",
  );
});
