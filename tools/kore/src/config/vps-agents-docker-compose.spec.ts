import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "./index.js";

const tasksPath = "infra/hosts/vps/roles/agents/tasks/main.yaml";
const defaultsPath = "infra/hosts/vps/roles/agents/defaults/main.yaml";
const pluginDirectory = "/usr/local/lib/docker/cli-plugins";
const pluginPath = `${pluginDirectory}/docker-compose`;

type Task = {
  name: string;
  "ansible.builtin.file"?: {
    path?: string;
    state?: string;
  };
  "ansible.builtin.get_url"?: {
    url?: string;
    dest?: string;
    checksum?: string;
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

function indexOfTask(
  tasks: Task[],
  predicate: (task: Task) => boolean,
): number {
  return tasks.findIndex(predicate);
}

test("the agents role pins Docker Compose 5.8.1 and its sha256, so each agent host gets the same plugin", async () => {
  const defaults = await readRoot(defaultsPath);
  assert.match(defaults, /^agents_docker_compose_version: "5\.8\.1"$/m);
  assert.match(
    defaults,
    /^agents_docker_compose_sha256: "cf2713394ca63900da5d00e0be12045634cea93a504e1ab2f2ae24eed7f2d359"$/m,
  );
});

test("the agents role downloads the pinned Compose plugin from the docker/compose release and refuses a download whose sha256 differs", async () => {
  const tasks = await readTasks();
  const download = tasks.find(
    (task) => task["ansible.builtin.get_url"]?.dest === pluginPath,
  );
  assert.ok(download, `the role downloads a plugin to ${pluginPath}`);
  assert.deepEqual(download["ansible.builtin.get_url"], {
    url: "https://github.com/docker/compose/releases/download/v{{ agents_docker_compose_version }}/docker-compose-linux-x86_64",
    dest: pluginPath,
    checksum: "sha256:{{ agents_docker_compose_sha256 }}",
    owner: "root",
    group: "root",
    mode: "0755",
  });
});

test("the agents role creates the Docker CLI plugin directory before it downloads the Compose plugin into it", async () => {
  const tasks = await readTasks();
  const directory = indexOfTask(
    tasks,
    (task) =>
      task["ansible.builtin.file"]?.path === pluginDirectory &&
      task["ansible.builtin.file"]?.state === "directory",
  );
  const download = indexOfTask(
    tasks,
    (task) => task["ansible.builtin.get_url"]?.dest === pluginPath,
  );
  assert.ok(directory >= 0, `the role creates ${pluginDirectory}`);
  assert.ok(
    download > directory,
    "the directory task comes before the download task",
  );
});
