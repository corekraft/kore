import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const rolePath = "infra/hosts/vps/roles/agent-sandbox-node";
const uninstallScript = "/usr/local/bin/k3s-agent-uninstall.sh";

type Task = {
  register?: string;
  when?: string | string[];
  "ansible.builtin.stat"?: { path: string };
  "ansible.builtin.command"?: { argv: string[] };
};

async function readRole<T>(file: string): Promise<T> {
  return parse(await readFile(join(await findRoot(), rolePath, file), "utf8"));
}

async function readTasks(): Promise<Task[]> {
  return (await readRole<Task[] | null>("tasks/main.yaml")) ?? [];
}

function conditionsOf(task: Task): string[] {
  return [task.when ?? []].flat();
}

async function runRole(vars: string[], token: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "agent-sandbox-node-"));
  const playbook = join(dir, "play.yaml");
  try {
    await writeFile(
      playbook,
      [
        "- hosts: localhost",
        "  gather_facts: false",
        "  roles:",
        `    - ${JSON.stringify(join(await findRoot(), rolePath))}`,
        "",
      ].join("\n"),
    );
    const { stdout } = await run(
      "ansible-playbook",
      [
        "-i",
        "localhost,",
        "-c",
        "local",
        "--check",
        playbook,
        ...vars.flatMap((value) => ["-e", value]),
      ],
      { env: { ...process.env, AGENT_NODE_K3S_TOKEN: token } },
    );
    return stdout;
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    return `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("agent_sandbox_node_join and agent_sandbox_node_remove are both false in defaults/main.yaml", async () => {
  const defaults =
    (await readRole<Record<string, unknown> | null>("defaults/main.yaml")) ?? {};
  assert.equal(defaults["agent_sandbox_node_join"], false);
  assert.equal(defaults["agent_sandbox_node_remove"], false);
});

test("every task of the role has a when: guard that names agent_sandbox_node_join or agent_sandbox_node_remove", async () => {
  const tasks = await readTasks();
  assert.ok(tasks.length > 0, "the role has no task");
  assert.deepEqual(
    tasks.filter(
      (task) =>
        !conditionsOf(task).some((condition) =>
          /^agent_sandbox_node_(join|remove) \| bool$/.test(condition),
        ),
    ),
    [],
  );
});

test('with join true and an empty token the role fails with "agent-sandbox-node: set AGENT_NODE_K3S_TOKEN from the secrets store"', async () => {
  const output = await runRole(["agent_sandbox_node_join=true"], "");
  assert.match(
    output,
    /"msg": "agent-sandbox-node: set AGENT_NODE_K3S_TOKEN from the secrets store"/,
  );
  assert.match(output, /failed=1 /);
});

test("the uninstall task runs /usr/local/bin/k3s-agent-uninstall.sh only when agent_sandbox_node_remove is true and the file exists", async () => {
  const tasks = await readTasks();
  const look = tasks.find(
    (task) => task["ansible.builtin.stat"]?.path === uninstallScript,
  );
  const uninstalls = tasks.filter((task) =>
    task["ansible.builtin.command"]?.argv.includes(uninstallScript),
  );
  assert.equal(uninstalls.length, 1);
  assert.deepEqual(uninstalls[0]?.["ansible.builtin.command"]?.argv, [
    uninstallScript,
  ]);
  assert.deepEqual(look && conditionsOf(look), [
    "agent_sandbox_node_remove | bool",
  ]);
  assert.deepEqual(uninstalls[0] && conditionsOf(uninstalls[0]), [
    "agent_sandbox_node_remove | bool",
    `${look?.register}.stat.exists`,
  ]);
});
