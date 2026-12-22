import assert from "node:assert/strict";
import { chmod, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  readRole,
  runRole,
  withDir,
} from "./vps-agent-sandbox-node-support.js";

const token = ["fake", "join", "token"].join("-");

async function installWith(body: string, vars: string[] = []): Promise<string> {
  return withDir(async (dir) => {
    const installer = join(dir, "install.sh");
    await writeFile(installer, `#!/bin/sh\n${body}\n`);
    await chmod(installer, 0o700);
    return runRole(
      [
        "agent_sandbox_node_join=true",
        "k3s_version=v0.0.0+k3s0",
        `agent_sandbox_node_installer_path=${installer}`,
        ...vars,
      ],
      ["--start-at-task", "Install the k3s agent"],
      token,
    );
  });
}

test("a failed installer run stops the role with its exit code and the log to read, and prints no token", async () => {
  const output = await installWith('echo "$K3S_TOKEN"; exit 7');
  assert.match(
    output,
    /"msg": "agent-sandbox-node: the k3s installer exited with code 7 \(124 means that it ran past 600 seconds\), and its output is hidden because the run holds the join token\. Run `journalctl -u k3s-agent` on kore-agent-runner\. If that is empty, check that kore-agent-runner can download the k3s release from github\.com\."/,
  );
  assert.match(output, /failed=1 /);
  assert.equal(output.includes(token), false);
});

test("an installer that does not return in time stops the role", async () => {
  const output = await installWith("exec sleep 20", [
    "agent_sandbox_node_install_timeout_seconds=2",
  ]);
  assert.match(
    output,
    /"msg": "agent-sandbox-node: the k3s installer exited with code 124 \(124 means that it ran past 2 seconds\), /,
  );
  assert.match(output, /failed=1 /);
  assert.equal(output.includes(token), false);
});

test("a changed k3s agent config restarts k3s-agent", async () => {
  const tasks = await readRole<
    {
      register?: string;
      when?: string | string[];
      "ansible.builtin.template"?: { src: string };
      "ansible.builtin.systemd_service"?: { name: string; state: string };
    }[]
  >("tasks/main.yaml");
  const config = tasks.find(
    (task) => task["ansible.builtin.template"]?.src === "config.yaml.j2",
  );
  const restart = tasks.find((task) => task["ansible.builtin.systemd_service"]);
  assert.deepEqual(restart?.["ansible.builtin.systemd_service"], {
    name: "k3s-agent",
    state: "restarted",
  });
  assert.deepEqual(restart?.when, [
    "agent_sandbox_node_join | bool",
    `${config?.register} is changed`,
    "agent_sandbox_node_install is not skipped",
  ]);
});
