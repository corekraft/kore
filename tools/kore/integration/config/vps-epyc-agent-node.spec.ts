import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath = "infra/hosts/vps/test/render-epyc-firewall.yaml";
const flagOn = ["epyc_network_agent_node_flag=true"];
const joinRules = [
  'iifname "incusbr-nonprod" oifname "incusbr-agents" ip saddr 10.81.0.10 ip daddr 10.82.0.10 tcp dport 10250 accept',
  'iifname "incusbr-nonprod" oifname "incusbr-agents" ip saddr 10.81.0.10 ip daddr 10.82.0.10 udp dport 8472 accept',
];
const prodEgressRule =
  'iifname "incusbr-prod" oifname != { "incusbr-prod", "incusbr-nonprod", "incusbr-agents" } accept';

async function renderFirewall(vars: string[] = []): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), "epyc-agent-node-"));
  const out = join(dir, "nftables.conf");
  try {
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      join(await findRoot(), playbookPath),
      ...[`out=${out}`, ...vars].flatMap((value) => ["-e", value]),
    ]);
    return (await readFile(out, "utf8"))
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function forwardChain(rules: string[]): string[] {
  const start = rules.indexOf("chain forward {");
  assert.notEqual(start, -1, "the firewall has no forward chain");
  return rules.slice(start + 1, rules.indexOf("}", start));
}

test("with the flag off, the rendered firewall holds no rule for port 10250 or port 8472", async () => {
  assert.deepEqual(
    (await renderFirewall()).filter((rule) => /\b(10250|8472)\b/.test(rule)),
    [],
  );
});

test("with the flag on, the forward chain holds exactly the two lines of the render ticket for kore-nonprod to kore-agent-runner, TCP 10250 and UDP 8472", async () => {
  assert.deepEqual(
    forwardChain(await renderFirewall(flagOn)).filter((rule) =>
      rule.startsWith('iifname "incusbr-nonprod" oifname "incusbr-agents"'),
    ),
    joinRules,
  );
});

test("the flag-on render differs from the flag-off render by exactly those two added lines", async () => {
  const off = await renderFirewall();
  const on = await renderFirewall(flagOn);
  const first = on.indexOf(joinRules[0] ?? "");
  assert.notEqual(first, -1, "the flag-on render holds no join rule");
  assert.deepEqual(on.slice(first, first + 2), joinRules);
  assert.deepEqual(on.toSpliced(first, 2), off);
});

test("no line lets the prod bridge reach the agents bridge, with the flag on or off", async () => {
  for (const vars of [[], flagOn]) {
    assert.deepEqual(
      forwardChain(await renderFirewall(vars)).filter((rule) =>
        rule.startsWith('iifname "incusbr-prod"'),
      ),
      [prodEgressRule],
    );
  }
});

test("the forward chain keeps policy drop", async () => {
  for (const vars of [[], flagOn]) {
    assert.equal(
      forwardChain(await renderFirewall(vars))[0],
      "type filter hook forward priority filter; policy drop;",
    );
  }
});
