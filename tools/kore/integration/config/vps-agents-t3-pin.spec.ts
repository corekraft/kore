import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, name);
  return block;
}

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

const defaultsPath = "infra/hosts/vps/roles/agents/defaults/main.yaml";
const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";

test("the agents role holds the t3 install behind a flag that defaults off and pins t3 to the exact 0.1.18 release and its checksum", async () => {
  const defaults = await readRoot(defaultsPath);
  assert.match(defaults, /^agents_t3_enabled: false$/m);
  assert.ok(
    defaults.indexOf("agents_t3_enabled:") <
      defaults.indexOf('agents_t3_version: "0.1.18"'),
    "the flag sits above the t3 pins",
  );
  assert.match(defaults, /^agents_t3_version: "0\.1\.18"$/m);
  assert.match(
    defaults,
    /^agents_t3_sha256: "f0e117ca1fd9319a6161db432f99db7f51ef26d59e1efdb5dd3001eab97f75b2"$/m,
  );
});

test("the t3 tasks run only while agents_t3_enabled is true", async () => {
  const tasks = await readRoot(tasksPath);
  for (const name of [
    "Read the installed t3 version",
    "Download the pinned t3",
    "Install t3",
    "Restart the t3 user service after an install",
  ]) {
    assert.match(taskBlock(tasks, name), /agents_t3_enabled/, name);
  }
});

test("t3 is downloaded from its pinned GitHub release and refused unless the checksum matches", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Download the pinned t3"),
    [
      "  register: agents_t3_download",
      "  ansible.builtin.get_url:",
      '    url: "https://github.com/pingdotgg/t3code/releases/download/v{{ agents_t3_version }}/t3-{{ agents_t3_version }}-linux-x64.tar.gz"',
      '    dest: "/var/cache/t3-{{ agents_t3_version }}-linux-x64.tar.gz"',
      '    checksum: "sha256:{{ agents_t3_sha256 }}"',
      "    owner: root",
      "    group: root",
      '    mode: "0644"',
      "  when:",
      "    - agents_t3_enabled",
      "    - agents_t3_installed.rc != 0 or agents_t3_version not in agents_t3_installed.stdout",
      "",
    ].join("\n"),
  );
});

test("t3 is unpacked with its top folder stripped into the agent's local bin, owned by the agent, and a check run that downloaded nothing skips it", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Install t3"),
    [
      "  ansible.builtin.unarchive:",
      '    src: "/var/cache/t3-{{ agents_t3_version }}-linux-x64.tar.gz"',
      '    dest: "/home/{{ agents_user }}/.local/bin"',
      "    remote_src: true",
      "    extra_opts:",
      "      - --strip-components=1",
      '    owner: "{{ agents_user }}"',
      '    group: "{{ agents_user }}"',
      '    mode: "0755"',
      "  register: agents_t3_install",
      "  when:",
      "    - agents_t3_enabled",
      "    - agents_t3_installed.rc != 0 or agents_t3_version not in agents_t3_installed.stdout",
      "    - not (ansible_check_mode and agents_t3_download.changed)",
      "",
    ].join("\n"),
  );
});

test("the install stays idempotent by skipping when the installed t3 already prints the pinned version", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Read the installed t3 version"),
    [
      "  ansible.builtin.command:",
      "    argv:",
      '      - "/home/{{ agents_user }}/.local/bin/t3"',
      "      - --version",
      "  become: true",
      '  become_user: "{{ agents_user }}"',
      "  environment:",
      '    HOME: "/home/{{ agents_user }}"',
      "  register: agents_t3_installed",
      "  changed_when: false",
      "  failed_when: false",
      "  check_mode: false",
      "  when: agents_t3_enabled",
      "",
    ].join("\n"),
  );
});

test("an install change restarts the t3 user service as the agent and a missing unit is not a failure", async () => {
  const tasks = await readRoot(tasksPath);
  assert.equal(
    taskBlock(tasks, "Restart the t3 user service after an install"),
    [
      "  ansible.builtin.command:",
      "    argv:",
      "      - systemctl",
      "      - --user",
      "      - restart",
      "      - t3code.service",
      "  become: true",
      '  become_user: "{{ agents_user }}"',
      "  environment:",
      '    HOME: "/home/{{ agents_user }}"',
      '    XDG_RUNTIME_DIR: "/run/user/{{ agents_account.uid }}"',
      "  failed_when: false",
      "  when:",
      "    - agents_t3_enabled",
      "    - agents_t3_install.changed",
      "    - not ansible_check_mode",
      "",
    ].join("\n"),
  );
});

test("t3 is installed after the agent's local bin directory exists", async () => {
  const tasks = await readRoot(tasksPath);
  const bin = tasks.indexOf("- name: Create the agent's local bin directory\n");
  const install = tasks.indexOf("- name: Install t3\n");
  assert.ok(bin >= 0 && install > bin);
});

test("the pinned t3 version appears only in the agents role defaults, not in its tasks or in .mise.toml", async () => {
  const root = await findRoot();
  const roleDir = join(root, "infra/hosts/vps/roles/agents");
  const holders: string[] = [];
  for (const file of await listFiles(roleDir)) {
    const text = await readFile(file, "utf8");
    if (text.includes("0.1.18")) {
      holders.push(relative(root, file).split("\\").join("/"));
    }
  }
  assert.deepEqual(holders, [defaultsPath]);
  const mise = await readRoot(".mise.toml");
  assert.doesNotMatch(mise, /0\.1\.18/);
});
