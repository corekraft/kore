import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const rolePath = "infra/hosts/vps/roles/agent-sandbox-node";
const uninstallScript = "/usr/local/bin/k3s-agent-uninstall.sh";

type Task = { when?: string | string[] };

async function readRole<T>(file: string): Promise<T> {
  return parse(await readFile(join(await findRoot(), rolePath, file), "utf8"));
}

async function withDir<T>(use: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "agent-sandbox-node-"));
  try {
    return await use(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function runRole(
  vars: string[],
  options: string[] = [],
): Promise<string> {
  return withDir(async (dir) => {
    const playbook = join(dir, "play.yaml");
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
    try {
      const { stdout } = await run(
        "ansible-playbook",
        [
          "-i",
          "localhost,",
          "-c",
          "local",
          ...options,
          playbook,
          ...vars.flatMap((value) => ["-e", value]),
        ],
        { env: { ...process.env, AGENT_NODE_K3S_TOKEN: "" } },
      );
      return stdout;
    } catch (error) {
      const failure = error as { stdout?: string; stderr?: string };
      return `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
    }
  });
}

async function uninstallRun(
  vars: string[],
  scriptExists: boolean,
): Promise<{ uninstalled: boolean; output: string }> {
  return withDir(async (dir) => {
    const script = join(dir, "k3s-agent-uninstall.sh");
    const marker = join(dir, "uninstalled");
    if (scriptExists) {
      await writeFile(script, `#!/bin/sh\necho done >'${marker}'\n`);
      await chmod(script, 0o700);
    }
    const output = await runRole([
      `agent_sandbox_node_uninstall_script=${script}`,
      ...vars,
    ]);
    const uninstalled = await readFile(marker, "utf8").then(
      () => true,
      () => false,
    );
    return { uninstalled, output };
  });
}

test("agent_sandbox_node_join and agent_sandbox_node_remove are both false in defaults/main.yaml", async () => {
  const defaults =
    (await readRole<Record<string, unknown> | null>("defaults/main.yaml")) ?? {};
  assert.equal(defaults["agent_sandbox_node_join"], false);
  assert.equal(defaults["agent_sandbox_node_remove"], false);
});

test("every task of the role has a when: guard that names agent_sandbox_node_join or agent_sandbox_node_remove", async () => {
  const tasks = (await readRole<Task[] | null>("tasks/main.yaml")) ?? [];
  assert.ok(tasks.length > 0, "the role has no task");
  assert.deepEqual(
    tasks.filter(
      (task) =>
        ![task.when ?? []]
          .flat()
          .some((condition) =>
            /^agent_sandbox_node_(join|remove) \| bool$/.test(condition),
          ),
    ),
    [],
  );
});

test('with join true and an empty token the role fails with "agent-sandbox-node: set AGENT_NODE_K3S_TOKEN from the secrets store"', async () => {
  const output = await runRole(["agent_sandbox_node_join=true"], ["--check"]);
  assert.match(
    output,
    /"msg": "agent-sandbox-node: set AGENT_NODE_K3S_TOKEN from the secrets store\. The variable is empty and agent_sandbox_node_join is true\."/,
  );
  assert.match(output, /failed=1 /);
});

test("the uninstall task runs /usr/local/bin/k3s-agent-uninstall.sh only when agent_sandbox_node_remove is true and the file exists", async () => {
  const defaults =
    (await readRole<Record<string, unknown> | null>("defaults/main.yaml")) ?? {};
  assert.equal(
    defaults["agent_sandbox_node_uninstall_script"],
    uninstallScript,
  );

  const off = await uninstallRun([], true);
  assert.equal(off.uninstalled, false);
  assert.match(off.output, /changed=0 .* failed=0 /);

  const removed = await uninstallRun(["agent_sandbox_node_remove=true"], true);
  assert.equal(removed.uninstalled, true);
  assert.match(removed.output, /changed=1 .* failed=0 /);

  const absent = await uninstallRun(["agent_sandbox_node_remove=true"], false);
  assert.match(absent.output, /changed=0 .* failed=0 /);

  const both = await uninstallRun(
    ["agent_sandbox_node_remove=true", "agent_sandbox_node_join=true"],
    true,
  );
  assert.equal(both.uninstalled, false);
  assert.match(
    both.output,
    /"msg": "agent-sandbox-node: agent_sandbox_node_join and agent_sandbox_node_remove are both true\. Set agent_sandbox_node_join to false to remove the node, or agent_sandbox_node_remove to false to join it\."/,
  );
  assert.match(both.output, /changed=0 .* failed=1 /);
});
