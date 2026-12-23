import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { runRole } from "./vps-agent-sandbox-node-support.js";

const run = promisify(execFile);
const playbookPath =
  "infra/hosts/vps/test/render-agent-sandbox-node-config.yaml";

async function renderConfig(
  reservedGib = 12,
): Promise<Record<string, unknown>> {
  const dir = await mkdtemp(join(tmpdir(), "agent-sandbox-node-config-"));
  const out = join(dir, "config.yaml");
  try {
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      join(await findRoot(), playbookPath),
      "-e",
      `out=${out}`,
      "-e",
      `agent_sandbox_node_reserved_gib=${reservedGib}`,
    ]);
    return parse(await readFile(out, "utf8")) ?? {};
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("the config holds the taint line node-taint: kore.dev/agent-sandbox=true:NoSchedule", async () => {
  assert.deepEqual((await renderConfig())["node-taint"], [
    "kore.dev/agent-sandbox=true:NoSchedule",
  ]);
});

test("the config holds the label line node-label: kore.dev/agent-sandbox=true", async () => {
  assert.deepEqual((await renderConfig())["node-label"], [
    "kore.dev/agent-sandbox=true",
  ]);
});

test("with join true and no agent_sandbox_node_reserved_gib the role refuses and says to measure the 24 h peak first", async () => {
  const output = await runRole(["agent_sandbox_node_join=true"], ["--check"]);
  assert.match(
    output,
    /"msg": "agent-sandbox-node: agent_sandbox_node_join is true and agent_sandbox_node_reserved_gib is not a whole number of GiB above 0\. Measure the 24 h peak memory use of the lanes on kore-agent-runner first \(infra\/plans\/28-agent-runner-migration\.md\), then set agent_sandbox_node_reserved_gib to that figure\."/,
  );
  assert.match(output, /changed=0 .* failed=1 /);
});

test("a value of 12 for agent_sandbox_node_reserved_gib renders 12Gi", async () => {
  assert.deepEqual((await renderConfig(12))["kubelet-arg"], [
    "system-reserved=memory=12Gi",
  ]);
});

test("the config holds no token and no server token key", async () => {
  assert.deepEqual(Object.keys(await renderConfig()).sort(), [
    "kubelet-arg",
    "node-label",
    "node-name",
    "node-taint",
  ]);
});
