import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "./index.js";

async function readHost(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, "infra/hosts/vps", path), "utf8");
}

function hostsOf(inventory: string): Record<string, Record<string, unknown>> {
  const parsed = parse(inventory) as {
    all: { hosts: Record<string, Record<string, unknown>> };
  };
  return parsed.all.hosts;
}

function rolesOf(playbook: string, hosts: string): string[] {
  const plays = parse(playbook) as Array<{
    hosts: string;
    roles: Array<string | { role: string }>;
  }>;
  const play = plays.find((candidate) => candidate.hosts === hosts);
  assert.ok(play, `a play converges ${hosts}`);
  return play.roles.map((role) =>
    typeof role === "string" ? role : role.role,
  );
}

test("the inventory names the judge machine at its judge-bridge address, reached through kore-epyc", async () => {
  const judge = hostsOf(await readHost("inventory.yaml"))["kore-judge"];
  assert.ok(judge, "the inventory names kore-judge");
  assert.equal(judge.ansible_host, "10.78.0.10");
  assert.equal(
    judge.ansible_ssh_common_args,
    "-o ProxyJump=debian@kore-epyc -o StrictHostKeyChecking=accept-new",
  );
});

test("the kore-epyc play makes the judge VM after the network rules name the judge bridge", async () => {
  const roles = rolesOf(await readHost("epyc.yaml"), "kore-epyc");
  assert.ok(roles.includes("judge"), "the kore-epyc play runs the judge role");
  assert.ok(roles.indexOf("epyc-network") < roles.indexOf("judge"));
});

test("the judge role names kore-epyc, never kore-vps, in the messages it prints", async () => {
  const converge = await readHost("roles/judge/templates/judge-converge.sh.j2");
  assert.doesNotMatch(converge, /kore-vps/);
  assert.match(converge, /on kore-epyc/);
});

test("the judge role and the network rules name the same judge bridge", async () => {
  const judgeDefaults = await readHost("roles/judge/defaults/main.yaml");
  const networkDefaults = await readHost(
    "roles/epyc-network/defaults/main.yaml",
  );
  const judgeBridge = /^judge_bridge: (\S+)$/m.exec(judgeDefaults)?.[1];
  const networkBridge = /^epyc_network_judge_bridge: (\S+)$/m.exec(
    networkDefaults,
  )?.[1];
  assert.ok(judgeBridge, "the judge role sets judge_bridge");
  assert.equal(networkBridge, judgeBridge);
});

test("the forward chain drops each new connection to the judge bridge before any VM rule accepts one", async () => {
  const template = await readHost(
    "roles/epyc-network/templates/nftables.conf.j2",
  );
  const lines = template.split("\n").map((line) => line.trim());
  const drop = lines.indexOf(
    'oifname "{{ epyc_network_judge_bridge }}" ct state new drop',
  );
  const vmEgress = lines.indexOf(
    'iifname "{{ vm.bridge }}" oifname != { {% for other in epyc_vms %}"{{ other.bridge }}"{{ ", " if not loop.last else "" }}{% endfor %} } accept',
  );
  assert.ok(drop >= 0, "the drop line exists");
  assert.ok(vmEgress > drop, "the drop comes before the VM egress rule");
});

test("the judge bridge gets DNS and DHCP from the host", async () => {
  const template = await readHost(
    "roles/epyc-network/templates/nftables.conf.j2",
  );
  assert.match(
    template,
    /iifname "\{\{ epyc_network_judge_bridge \}\}" udp dport \{ 53, 67 \} accept/,
  );
  assert.match(
    template,
    /iifname "\{\{ epyc_network_judge_bridge \}\}" tcp dport 53 accept/,
  );
});

test("the judge bridge reaches the internet and not the tailnet or a VM bridge", async () => {
  const template = await readHost(
    "roles/epyc-network/templates/nftables.conf.j2",
  );
  assert.ok(
    template
      .split("\n")
      .map((line) => line.trim())
      .includes(
        'iifname "{{ epyc_network_judge_bridge }}" oifname != { {% for vm in epyc_vms %}"{{ vm.bridge }}", {% endfor %}"{{ epyc_network_judge_bridge }}", "tailscale0" } accept',
      ),
  );
});
