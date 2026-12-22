import assert from "node:assert/strict";
import { test } from "vitest";
import { readRole } from "./vps-agent-sandbox-node-support.js";

type Task = {
  register?: string;
  failed_when?: boolean;
  when?: string | string[];
  "ansible.builtin.command"?: string | { argv: string[] };
  "ansible.builtin.assert"?: { that: string[]; fail_msg: string };
};

test("a failed installer run stops the role with its exit code and the log to read, which no_log would hide", async () => {
  const tasks = await readRole<Task[]>("tasks/main.yaml");
  const index = tasks.findIndex((task) =>
    String(task["ansible.builtin.command"]).includes("k3s-install-"),
  );
  const install = tasks[index];
  const refusal = tasks[index + 1];

  assert.equal(install?.failed_when, false);
  assert.deepEqual(refusal?.when, [
    "agent_sandbox_node_join | bool",
    `${install?.register} is not skipped`,
  ]);
  assert.deepEqual(refusal?.["ansible.builtin.assert"]?.that, [
    `${install?.register}.rc == 0`,
  ]);
  assert.equal(
    refusal?.["ansible.builtin.assert"]?.fail_msg,
    `agent-sandbox-node: the k3s installer exited with code {{ ${install?.register}.rc }}, and its output is hidden because the run holds the join token. Run \`journalctl -u k3s-agent\` on kore-agent-runner. If that is empty, check that kore-agent-runner can download the k3s release from github.com.`,
  );
});
