import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath =
  "infra/hosts/vps/test/render-agent-sandbox-node-config.yaml";

async function renderConfig(
  vars: string[] = [],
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
      ...[`out=${out}`, ...vars].flatMap((value) => ["-e", value]),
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

test("the default reservation renders as system-reserved=memory=30Gi", async () => {
  assert.deepEqual((await renderConfig())["kubelet-arg"], [
    "system-reserved=memory=30Gi",
  ]);
});

test("a value of 12 for agent_sandbox_node_reserved_gib renders 12Gi", async () => {
  const config = await renderConfig(["agent_sandbox_node_reserved_gib=12"]);
  assert.deepEqual(config["kubelet-arg"], ["system-reserved=memory=12Gi"]);
});

test("the config holds no token and no server token key", async () => {
  assert.deepEqual(Object.keys(await renderConfig()).sort(), [
    "kubelet-arg",
    "node-label",
    "node-taint",
  ]);
});
