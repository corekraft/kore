import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath = "infra/hosts/vps/test/render-epyc-firewall.yaml";
const publicInterface = "ens3";
const prodAddress = "10.80.0.10";
const prodBridge = "incusbr-prod";
const nonprodAddress = "10.81.0.10";
const nonprodBridge = "incusbr-nonprod";
const publicOn = {
  epyc_network_public_ports_flag: "true",
  epyc_network_public_interface: publicInterface,
};

type Overlay = {
  externalGateway: { service: { nodePort: number; httpsNodePort: number } };
};

async function readRepo(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function renderFirewall(vars: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "epyc-public-ports-"));
  const out = join(dir, "nftables.conf");
  try {
    const playbook = join(await findRoot(), playbookPath);
    const extra = Object.entries({ out, ...vars }).flatMap(([name, value]) => [
      "-e",
      `${name}=${value}`,
    ]);
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      playbook,
      ...extra,
    ]);
    return await readFile(out, "utf8");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function refusal(vars: Record<string, string>): Promise<string> {
  try {
    await renderFirewall(vars);
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    return `${failure.stdout ?? ""}${failure.stderr ?? ""}`;
  }
  return assert.fail("the render succeeded, but it should refuse");
}

function rulesOf(rendered: string): string[] {
  return rendered
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function assertRule(rendered: string, rule: string): void {
  assert.ok(rulesOf(rendered).includes(rule), `missing rule: ${rule}`);
}

async function gatewayNodePorts(): Promise<{ http: number; https: number }> {
  const overlay: Overlay = JSON.parse(
    await readRepo("infra/environments/vps/values/platform-config.yaml"),
  );
  return {
    http: overlay.externalGateway.service.nodePort,
    https: overlay.externalGateway.service.httpsNodePort,
  };
}

test("the public ports flag is in the epyc network role and is false, and the public interface has no default", async () => {
  const defaults = await readRepo(
    "infra/hosts/vps/roles/epyc-network/defaults/main.yaml",
  );
  assert.match(defaults, /^epyc_network_public_ports_flag: false$/m);
  assert.doesNotMatch(defaults, /^epyc_network_public_interface:/m);
});

test("the kore-epyc play converges the epyc network role, so the public ports reach the host", async () => {
  assert.match(
    await readRepo("infra/hosts/vps/epyc.yaml"),
    /^    - epyc-network$/m,
  );
});

test("the kore-epyc play reads the prod overlay's epyc-public-ports feature into the public ports flag, as the vps play reads its features", async () => {
  const [koreEpycPlay] = (await readRepo("infra/hosts/vps/epyc.yaml")).split(
    "- name: Converge the k3s VMs",
  );
  assert.match(
    koreEpycPlay ?? "",
    /^ {4}epyc_network_public_ports_flag: >-\n {6}\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/prod\/environment\.yaml'\)\n {6}\| from_yaml\)\.features\['epyc-public-ports'\] \| default\(false\) \}\}$/m,
  );
});

test("the epyc-public-ports feature is off in the prod overlay, and the flag catalog applies it to prod only", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.features?.["epyc-public-ports"], false);
  const catalog: { flags: { name: string; applies: string[] }[] } = JSON.parse(
    await readRepo("infra/catalog/flags.yaml"),
  );
  const entry = catalog.flags.find(({ name }) => name === "epyc-public-ports");
  assert.deepEqual(entry?.applies, ["prod"]);
});

test("with the public ports flag off, the firewall renders no rule for the public ports", async () => {
  const rendered = await renderFirewall({});
  assert.doesNotMatch(rendered, /\b30080\b|\b30444\b/);
  assert.doesNotMatch(rendered, /tcp dport \{ 80, 443 \}/);
});

test("with the public ports flag on, the firewall accepts public TCP 80 and 443 on the public interface", async () => {
  const rendered = await renderFirewall(publicOn);
  assertRule(
    rendered,
    `iifname "${publicInterface}" tcp dport { 80, 443 } accept`,
  );
});

test("with the public ports flag on, public TCP 80 and 443 reach the prod VM's Gateway node ports that the vps overlay sets", async () => {
  const { http, https } = await gatewayNodePorts();
  const rendered = await renderFirewall(publicOn);
  assertRule(
    rendered,
    `iifname "${publicInterface}" tcp dport 80 dnat ip to ${prodAddress}:${http}`,
  );
  assertRule(
    rendered,
    `iifname "${publicInterface}" tcp dport 443 dnat ip to ${prodAddress}:${https}`,
  );
  assertRule(
    rendered,
    `iifname "${publicInterface}" oifname "${prodBridge}" ip daddr ${prodAddress} tcp dport { ${http}, ${https} } ct status dnat accept`,
  );
});

test("with the public ports flag on, the firewall adds rules only for the public interface, and none for the nonprod VM", async () => {
  const off = rulesOf(await renderFirewall({}));
  const added = rulesOf(await renderFirewall(publicOn)).filter(
    (rule) => !off.includes(rule),
  );
  assert.ok(added.length > 0, "the flag on adds no rule");
  for (const rule of added) {
    assert.ok(
      rule.includes(publicInterface),
      `added rule names no public interface: ${rule}`,
    );
    assert.ok(
      !rule.includes(nonprodAddress) && !rule.includes(nonprodBridge),
      `added rule names the nonprod VM: ${rule}`,
    );
  }
});

test("with the public ports flag on and no public interface, the render refuses and names the variable to set", async () => {
  const message = await refusal({ epyc_network_public_ports_flag: "true" });
  assert.match(message, /epyc_network_public_interface/);
});
