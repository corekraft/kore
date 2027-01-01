import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "./index.js";

const flagVariable = "agents_t3_enabled";
const flagWhen = `${flagVariable} | bool`;
const skipWhen =
  "agents_t3_installed.rc != 0 or agents_t3_version not in agents_t3_installed.stdout";
const checkModeWhen = "not (ansible_check_mode and agents_t3_download.changed)";
const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";
const t3Tasks = [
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
  name: string;
  when?: unknown;
  become?: boolean;
  become_user?: string;
  environment?: Record<string, string>;
  register?: string;
  changed_when?: unknown;
  failed_when?: unknown;
  check_mode?: unknown;
  "ansible.builtin.command"?: { argv?: string[] };
  "ansible.builtin.get_url"?: {
    url?: string;
    dest?: string;
    checksum?: string;
  };
  "ansible.builtin.file"?: {
    path?: string;
    src?: string;
    dest?: string;
    state?: string;
    force?: boolean;
    follow?: boolean;
    owner?: string;
    group?: string;
    mode?: string;
  };
  "ansible.builtin.unarchive"?: {
    src?: string;
    dest?: string;
    remote_src?: boolean;
    extra_opts?: string[];
    owner?: string;
    group?: string;
  };
  "ansible.builtin.copy"?: {
    dest?: string;
    content?: string;
    owner?: string;
    group?: string;
    mode?: string;
  };
};

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function readTasks(): Promise<Task[]> {
  return parse(await readRoot(tasksPath)) as Task[];
}

function taskNamed(tasks: Task[], name: string): Task {
  const task = tasks.find((candidate) => candidate.name === name);
  assert.ok(task, `the role has no task named "${name}"`);
  return task;
}

function whenOf(task: Task): unknown[] {
  if (task.when === undefined) {
    return [];
  }
  return Array.isArray(task.when) ? task.when : [task.when];
}

test("the t3 tasks run only while agents_t3_enabled is true", async () => {
  const tasks = await readTasks();
  for (const name of t3Tasks) {
    assert.ok(
      whenOf(taskNamed(tasks, name)).includes(flagWhen),
      `${name} must run only when ${flagWhen}`,
    );
  }
});

test("t3 is downloaded from its pinned GitHub release and refused unless the checksum matches", async () => {
  const tasks = await readTasks();
  const download = taskNamed(tasks, "Download the pinned t3")[
    "ansible.builtin.get_url"
  ];
  assert.equal(
    download?.url,
    "https://github.com/pingdotgg/t3code/releases/download/v{{ agents_t3_version }}/t3-{{ agents_t3_version }}-linux-x64.tar.gz",
  );
  assert.equal(
    download?.dest,
    "/var/cache/t3-{{ agents_t3_version }}-linux-x64.tar.gz",
  );
  assert.equal(download?.checksum, "sha256:{{ agents_t3_sha256 }}");
  const text = await readRoot(tasksPath);
  assert.match(
    text,
    /^    url: "https:\/\/github\.com\/pingdotgg\/t3code\/releases\/download\/v\{\{ agents_t3_version \}\}\/t3-\{\{ agents_t3_version \}\}-linux-x64\.tar\.gz"$/m,
  );
  assert.match(text, /^    checksum: "sha256:\{\{ agents_t3_sha256 \}\}"$/m);
});

test("the runtime versions directory exists before the unpack, owned by the agent", async () => {
  const tasks = await readTasks();
  const unpack = taskNamed(
    tasks,
    "Unpack the pinned t3 into its runtime version directory",
  )["ansible.builtin.unarchive"];
  const versions = taskNamed(tasks, "Create the t3 runtime versions directory")[
    "ansible.builtin.file"
  ];
  assert.equal(
    versions?.path,
    "/home/{{ agents_user }}/.t3/runtime/versions/{{ agents_t3_version }}",
  );
  assert.equal(versions?.path, unpack?.dest);
  assert.equal(versions?.state, "directory");
  assert.equal(versions?.owner, "{{ agents_user }}");
  assert.equal(versions?.group, "{{ agents_user }}");
  assert.equal(versions?.mode, "0755");
  const text = await readRoot(tasksPath);
  assert.ok(
    text.indexOf("- name: Create the t3 runtime versions directory\n") <
      text.indexOf(
        "- name: Unpack the pinned t3 into its runtime version directory\n",
      ),
    "the runtime version directory exists before the unpack runs",
  );
});

test("the pinned tarball is unpacked with the top folder stripped into the runtime versions directory", async () => {
  const tasks = await readTasks();
  const unpack = taskNamed(
    tasks,
    "Unpack the pinned t3 into its runtime version directory",
  )["ansible.builtin.unarchive"];
  assert.equal(
    unpack?.src,
    "/var/cache/t3-{{ agents_t3_version }}-linux-x64.tar.gz",
  );
  assert.equal(
    unpack?.dest,
    "/home/{{ agents_user }}/.t3/runtime/versions/{{ agents_t3_version }}",
  );
  assert.equal(unpack?.remote_src, true);
  assert.deepEqual(unpack?.extra_opts, ["--strip-components=1"]);
  assert.equal(unpack?.owner, "{{ agents_user }}");
  assert.equal(unpack?.group, "{{ agents_user }}");
});

test("the t3 install-complete marker holds the pinned version", async () => {
  const tasks = await readTasks();
  const marker = taskNamed(tasks, "Write the t3 install-complete marker")[
    "ansible.builtin.copy"
  ];
  assert.equal(
    marker?.dest,
    "/home/{{ agents_user }}/.t3/runtime/versions/{{ agents_t3_version }}/.install-complete",
  );
  assert.equal(marker?.content, "{{ agents_t3_version }}\n");
  assert.equal(marker?.owner, "{{ agents_user }}");
  assert.equal(marker?.group, "{{ agents_user }}");
  assert.equal(marker?.mode, "0644");
});

test("the t3 launcher is a symlink to the pinned runtime binary", async () => {
  const tasks = await readTasks();
  const link = taskNamed(tasks, "Point the t3 launcher at the pinned runtime")[
    "ansible.builtin.file"
  ];
  assert.equal(
    link?.src,
    "/home/{{ agents_user }}/.t3/runtime/versions/{{ agents_t3_version }}/t3",
  );
  assert.equal(link?.dest, "/home/{{ agents_user }}/.local/bin/t3");
  assert.equal(link?.state, "link");
  assert.equal(link?.force, true);
  assert.equal(link?.follow, false);
  assert.equal(link?.owner, "{{ agents_user }}");
  assert.equal(link?.group, "{{ agents_user }}");
  const text = await readRoot(tasksPath);
  assert.doesNotMatch(text, /systemctl --user restart/);
  assert.equal(
    tasks.some((task) => task.name === "Restart the t3 user service"),
    false,
  );
});

test("the service step runs t3 service install as the agent user and fails closed", async () => {
  const tasks = await readTasks();
  const service = taskNamed(tasks, "Install the t3 user service");
  assert.deepEqual(service["ansible.builtin.command"]?.argv, [
    "/home/{{ agents_user }}/.local/bin/t3",
    "service",
    "install",
  ]);
  assert.equal(service.become, true);
  assert.equal(service.become_user, "{{ agents_user }}");
  assert.equal(service.environment?.HOME, "/home/{{ agents_user }}");
  assert.equal(
    service.environment?.XDG_RUNTIME_DIR,
    "/run/user/{{ agents_account.uid }}",
  );
  assert.equal(service.failed_when, undefined);
  assert.deepEqual(whenOf(service), [flagWhen, "not ansible_check_mode"]);
  assert.equal(whenOf(service).includes(skipWhen), false);
});

test("linger is on before t3 service install runs on an empty target", async () => {
  const lines = (await readRoot(tasksPath)).split("\n");
  const lingerLine = lines.indexOf(
    "- name: Let the agent's user services run without a login",
  );
  const serviceLine = lines.indexOf("- name: Install the t3 user service");
  assert.ok(lingerLine >= 0, "the linger task exists");
  assert.ok(serviceLine >= 0, "the t3 service task exists");
  assert.ok(
    lingerLine < serviceLine,
    "linger is on before t3 service install runs on an empty target",
  );
});

test("the installed t3 version is read without failing when t3 is absent", async () => {
  const tasks = await readTasks();
  const read = taskNamed(tasks, "Read the installed t3 version");
  assert.deepEqual(read["ansible.builtin.command"]?.argv, [
    "/home/{{ agents_user }}/.local/bin/t3",
    "--version",
  ]);
  assert.equal(read.register, "agents_t3_installed");
  assert.equal(read.changed_when, false);
  assert.equal(read.failed_when, false);
  assert.equal(read.check_mode, false);
  assert.deepEqual(whenOf(read), [flagWhen]);
});

test("the download, unpack, marker and symlink steps skip when the installed t3 already prints the pinned version", async () => {
  const tasks = await readTasks();
  for (const name of [
    "Download the pinned t3",
    "Create the t3 runtime versions directory",
    "Unpack the pinned t3 into its runtime version directory",
    "Write the t3 install-complete marker",
    "Point the t3 launcher at the pinned runtime",
  ]) {
    assert.ok(
      whenOf(taskNamed(tasks, name)).includes(skipWhen),
      `${name} must skip when the installed t3 already prints the pinned version`,
    );
  }
  for (const name of [
    "Unpack the pinned t3 into its runtime version directory",
    "Write the t3 install-complete marker",
    "Point the t3 launcher at the pinned runtime",
  ]) {
    assert.ok(
      whenOf(taskNamed(tasks, name)).includes(checkModeWhen),
      `${name} must keep the check-mode guard`,
    );
  }
});

test("the service step still runs on retry when the installed version matches", async () => {
  const tasks = await readTasks();
  assert.equal(
    whenOf(taskNamed(tasks, "Install the t3 user service")).includes(skipWhen),
    false,
    "the service step runs even when the installed version matches, so a retry repairs the unit",
  );
});

test("the agent's t3 directory is 0700 and the flag enforces it even when the pinned version matches", async () => {
  const directory = taskNamed(
    await readTasks(),
    "Create the agent's t3 directory",
  );
  const file = directory["ansible.builtin.file"];
  assert.equal(file?.path, "/home/{{ agents_user }}/.t3");
  assert.equal(file?.state, "directory");
  assert.equal(file?.owner, "{{ agents_user }}");
  assert.equal(file?.group, "{{ agents_user }}");
  assert.equal(file?.mode, "0700");
  assert.deepEqual(whenOf(directory), [flagWhen]);
  assert.equal(whenOf(directory).includes(skipWhen), false);
});

test("t3 is installed after the agent's local bin directory exists", async () => {
  const text = await readRoot(tasksPath);
  const bin = text.indexOf("- name: Create the agent's local bin directory\n");
  const install = text.indexOf(
    "- name: Unpack the pinned t3 into its runtime version directory\n",
  );
  assert.ok(bin >= 0 && install > bin);
});
