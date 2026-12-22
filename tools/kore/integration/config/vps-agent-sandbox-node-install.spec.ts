import assert from "node:assert/strict";
import { test } from "vitest";
import { readRole } from "./vps-agent-sandbox-node-support.js";

const guard = "agent_sandbox_node_join | bool";
const installerPath = "{{ agent_sandbox_node_installer_path }}";
const tokenLookup = "lookup('ansible.builtin.env', 'AGENT_NODE_K3S_TOKEN')";

type Task = {
  when?: string | string[];
  no_log?: boolean;
  environment?: Record<string, string>;
  "ansible.builtin.get_url"?: {
    url: string;
    dest: string;
    checksum: string;
  };
  "ansible.builtin.command"?: { argv: string[] };
};

async function readTasks(): Promise<Task[]> {
  return readRole<Task[]>("tasks/main.yaml");
}

function installsOf(tasks: Task[]): Task[] {
  return tasks.filter((task) =>
    task["ansible.builtin.command"]?.argv.includes(installerPath),
  );
}

test("the install task has the guard when: agent_sandbox_node_join | bool", async () => {
  assert.deepEqual(
    installsOf(await readTasks()).map((task) => task.when),
    [guard],
  );
});

test("the installer is fetched with get_url and the checksum k3s_installer_sha256, and runs at k3s_version", async () => {
  const defaults =
    await readRole<Record<string, unknown>>("defaults/main.yaml");
  assert.equal(
    defaults["agent_sandbox_node_installer_path"],
    "/usr/local/lib/k3s-install-{{ k3s_version }}.sh",
  );
  const tasks = await readTasks();
  const downloads = tasks.flatMap(
    (task) => task["ansible.builtin.get_url"] ?? [],
  );
  assert.deepEqual(
    downloads.map(({ url, dest, checksum }) => ({ url, dest, checksum })),
    [
      {
        url: "https://raw.githubusercontent.com/k3s-io/k3s/{{ k3s_version | urlencode }}/install.sh",
        dest: installerPath,
        checksum: "sha256:{{ k3s_installer_sha256 }}",
      },
    ],
  );
  assert.deepEqual(
    installsOf(tasks).map((task) => task.environment),
    [
      {
        INSTALL_K3S_VERSION: "{{ k3s_version }}",
        K3S_URL: "{{ agent_sandbox_node_server_url }}",
        K3S_TOKEN: `{{ ${tokenLookup} }}`,
      },
    ],
  );
});

test("every task that uses AGENT_NODE_K3S_TOKEN has no_log: true", async () => {
  const users = (await readTasks()).filter((task) =>
    JSON.stringify(task).includes(tokenLookup),
  );
  assert.equal(users.length, 2);
  assert.deepEqual(
    users.map((task) => task.no_log),
    [true, true],
  );
});
