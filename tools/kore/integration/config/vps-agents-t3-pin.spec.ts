import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const flagName = "t3-code";
const flagVariable = "agents_t3_enabled";
const flagWhen = `${flagVariable} | bool`;
const skipWhen =
  "agents_t3_installed.rc != 0 or agents_t3_version not in agents_t3_installed.stdout";
const checkModeWhen =
  "not (ansible_check_mode and agents_t3_download.changed)";
const roleDir = "infra/hosts/vps/roles/agents";
const defaultsPath = `${roleDir}/defaults/main.yaml`;
const tasksPath = `${roleDir}/tasks/main.yaml`;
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
type Play = {
  hosts: string;
  roles?: unknown[];
  vars?: Record<string, unknown>;
};

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function readParsed(path: string): Promise<unknown> {
  return parse(await readRoot(path));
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

function findFlagEntry(node: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findFlagEntry(item);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
  if (node !== null && typeof node === "object") {
    const record = node as Record<string, unknown>;
    if (record.name === flagName) {
      return record;
    }
    for (const value of Object.values(record)) {
      const found = findFlagEntry(value);
      if (found !== undefined) {
        return found;
      }
    }
  }
  return undefined;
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

test("the t3-code flag is declared in the catalog for prod alone, where the kore-agent-runner play reads it", async () => {
  const entry = findFlagEntry(await readParsed("infra/catalog/flags.yaml"));
  assert.ok(
    entry,
    `add ${flagName} to infra/catalog/flags.yaml with kind feature and applies prod`,
  );
  assert.equal(entry.kind, "feature");
  assert.deepEqual(entry.applies, ["prod"]);
});

test("the prod overlay sets t3-code false and no other overlay lists it", async () => {
  const prod = (await readParsed(
    "infra/environments/prod/environment.yaml",
  )) as { features: Record<string, unknown> };
  assert.equal(prod.features[flagName], false);
  for (const name of ["local", "vps", "managed-example", "nonprod"]) {
    const overlay = (await readParsed(
      `infra/environments/${name}/environment.yaml`,
    )) as { features: Record<string, unknown> };
    assert.equal(Object.hasOwn(overlay.features, flagName), false, name);
  }
});

test("the role has no bare t3 flag default and the kore-agent-runner play reads t3-code from the prod overlay with default false", async () => {
  const defaults = (await readParsed(defaultsPath)) as Record<string, unknown>;
  assert.equal(
    Object.hasOwn(defaults, flagVariable),
    false,
    `remove ${flagVariable} from the role defaults`,
  );
  const plays = (await readParsed("infra/hosts/vps/epyc.yaml")) as Play[];
  const play = plays.find(
    (candidate) => candidate.hosts === "kore-agent-runner",
  );
  assert.ok(play, "the epyc play has no kore-agent-runner play");
  const read = play.vars?.[flagVariable];
  assert.ok(typeof read === "string", "the play sets no flag read");
  assert.match(read, /environments\/prod\/environment\.yaml/);
  assert.match(
    read,
    new RegExp(`features\\['${flagName}'\\] \\| default\\(false\\)`),
  );
});

test("the agents role pins t3 to the exact 0.1.18 release and the checksum of its linux x64 tarball", async () => {
  const defaults = await readRoot(defaultsPath);
  assert.match(defaults, /^agents_t3_version: "0\.1\.18"$/m);
  assert.match(
    defaults,
    /^agents_t3_sha256: "f0e117ca1fd9319a6161db432f99db7f51ef26d59e1efdb5dd3001eab97f75b2"$/m,
  );
});

test("the t3 tasks run only while agents_t3_enabled is true", async () => {
  const tasks = (await readParsed(tasksPath)) as Task[];
  for (const name of t3Tasks) {
    assert.ok(
      whenOf(taskNamed(tasks, name)).includes(flagWhen),
      `${name} must run only when ${flagWhen}`,
    );
  }
});

test("t3 is downloaded from its pinned GitHub release and refused unless the checksum matches", async () => {
  const tasks = (await readParsed(tasksPath)) as Task[];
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
  assert.match(
    text,
    /^    checksum: "sha256:\{\{ agents_t3_sha256 \}\}"$/m,
  );
});

test("the pinned tarball is unpacked with the top folder stripped into the runtime versions directory and marked complete", async () => {
  const tasks = (await readParsed(tasksPath)) as Task[];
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

test("the t3 launcher is a symlink to the pinned runtime binary", async () => {
  const tasks = (await readParsed(tasksPath)) as Task[];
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
  const tasks = (await readParsed(tasksPath)) as Task[];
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

test("the install stays idempotent through the version check, and the service step still runs on retry", async () => {
  const tasks = (await readParsed(tasksPath)) as Task[];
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

  for (const name of [
    "Download the pinned t3",
    "Create the agent's t3 directory",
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
  assert.equal(
    whenOf(taskNamed(tasks, "Install the t3 user service")).includes(skipWhen),
    false,
    "the service step runs even when the installed version matches, so a retry repairs the unit",
  );
});

test("t3 is installed after the agent's local bin directory exists", async () => {
  const text = await readRoot(tasksPath);
  const bin = text.indexOf("- name: Create the agent's local bin directory\n");
  const install = text.indexOf(
    "- name: Unpack the pinned t3 into its runtime version directory\n",
  );
  assert.ok(bin >= 0 && install > bin);
});

test("the pinned t3 version appears only in the agents role defaults, not in its tasks or in .mise.toml", async () => {
  const root = await findRoot();
  const holders: string[] = [];
  for (const file of await listFiles(join(root, roleDir))) {
    const text = await readFile(file, "utf8");
    if (text.includes("0.1.18")) {
      holders.push(relative(root, file).split("\\").join("/"));
    }
  }
  assert.deepEqual(holders, [defaultsPath]);
  const mise = await readRoot(".mise.toml");
  assert.doesNotMatch(mise, /0\.1\.18/);
});
