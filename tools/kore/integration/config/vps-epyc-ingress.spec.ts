import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath = "infra/hosts/vps/test/render-epyc-ingress.yaml";
const publicInterface = "ens3";
const prodAddress = "10.80.0.10";
const nonprodAddress = "10.81.0.10";
const prodHost = "prod.example.test";
const nonprodHost = "nonprod.example.test";
const nodePorts = {
  "kore-prod": { http: 30080, https: 30444 },
  "kore-nonprod": { http: 31080, https: 31444 },
};
const routes = [
  { host: prodHost, cluster: "kore-prod" },
  { host: nonprodHost, cluster: "kore-nonprod" },
];
const proxyOn = {
  epyc_ingress_proxy: true,
  epyc_ingress_public_interface: publicInterface,
  epyc_ingress_routes: routes,
  epyc_ingress_node_ports: nodePorts,
};

async function readRepo(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

async function readIfWritten(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function renderIngress(
  vars: Record<string, unknown>,
): Promise<string | null> {
  const dir = await mkdtemp(join(tmpdir(), "epyc-ingress-"));
  const out = join(dir, "haproxy.cfg");
  try {
    const playbook = join(await findRoot(), playbookPath);
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      playbook,
      "--extra-vars",
      JSON.stringify({ out, ...vars }),
    ]);
    return await readIfWritten(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function refusal(vars: Record<string, unknown>): Promise<string> {
  try {
    await renderIngress(vars);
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

test("the proxy flag is in the epyc ingress role and is false, and the public interface has no default", async () => {
  const defaults = await readRepo(
    "infra/hosts/vps/roles/epyc-ingress/defaults/main.yaml",
  );
  assert.match(defaults, /^epyc_ingress_proxy: false$/m);
  assert.doesNotMatch(defaults, /^epyc_ingress_public_interface:/m);
});

test("the kore-epyc play converges the epyc ingress role after the network role", async () => {
  assert.match(
    await readRepo("infra/hosts/vps/epyc.yaml"),
    /^    - epyc-network\n    - epyc-ingress$/m,
  );
});

test("the kore-epyc play reads the prod overlay's epyc-ingress-proxy feature into the proxy flag, as the vps play reads its features", async () => {
  const [koreEpycPlay] = (await readRepo("infra/hosts/vps/epyc.yaml")).split(
    "- name: Converge the k3s VMs",
  );
  assert.match(
    koreEpycPlay ?? "",
    /^ {4}epyc_ingress_proxy: >-\n {6}\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/prod\/environment\.yaml'\)\n {6}\| from_yaml\)\.features\['epyc-ingress-proxy'\] \| default\(false\) \}\}$/m,
  );
});

test("the epyc-ingress-proxy feature is off in the prod overlay, and the flag catalog applies it to prod only", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.features?.["epyc-ingress-proxy"], false);
  const catalog: { flags: { name: string; applies: string[] }[] } = JSON.parse(
    await readRepo("infra/catalog/flags.yaml"),
  );
  const entry = catalog.flags.find(({ name }) => name === "epyc-ingress-proxy");
  assert.deepEqual(entry?.applies, ["prod"]);
});

test("with the proxy flag off, the render writes no HAProxy config", async () => {
  assert.equal(await renderIngress({}), null);
});

test("with the proxy flag on, the proxy listens on TCP 80 and 443 of the public interface only", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(rendered, `bind :443 interface ${publicInterface}`);
  assertRule(rendered, `bind :80 interface ${publicInterface}`);
  assert.doesNotMatch(rendered, /^\s*bind (?!:\d+ interface )/m);
});

test("with the proxy flag on, TCP 443 routes each host name by its SNI to that cluster's Gateway HTTPS node port", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(
    rendered,
    `use_backend kore-prod-https if { req.ssl_sni -i ${prodHost} }`,
  );
  assertRule(
    rendered,
    `use_backend kore-nonprod-https if { req.ssl_sni -i ${nonprodHost} }`,
  );
  assertRule(
    rendered,
    `server kore-prod ${prodAddress}:${nodePorts["kore-prod"].https}`,
  );
  assertRule(
    rendered,
    `server kore-nonprod ${nonprodAddress}:${nodePorts["kore-nonprod"].https}`,
  );
});

test("with the proxy flag on, TCP 80 routes each host name by its Host header to that cluster's Gateway HTTP node port", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(
    rendered,
    `use_backend kore-prod-http if { hdr(host) -i ${prodHost} }`,
  );
  assertRule(
    rendered,
    `use_backend kore-nonprod-http if { hdr(host) -i ${nonprodHost} }`,
  );
  assertRule(
    rendered,
    `server kore-prod ${prodAddress}:${nodePorts["kore-prod"].http}`,
  );
  assertRule(
    rendered,
    `server kore-nonprod ${nonprodAddress}:${nodePorts["kore-nonprod"].http}`,
  );
});

test("with the proxy flag on, a host name never reaches the other cluster's VM", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  const prodServers = rulesOf(rendered).filter((line) =>
    line.startsWith("server kore-prod "),
  );
  assert.equal(prodServers.length, 2);
  for (const server of prodServers) {
    assert.ok(server.includes(prodAddress), `wrong VM: ${server}`);
    assert.ok(!server.includes(nonprodAddress), `wrong VM: ${server}`);
  }
});

test("with the proxy flag on and no public interface, the render refuses and names the variable to set", async () => {
  const message = await refusal({
    epyc_ingress_proxy: true,
    epyc_ingress_routes: routes,
    epyc_ingress_node_ports: nodePorts,
  });
  assert.match(message, /epyc_ingress_public_interface/);
});

test("with the proxy flag on and no node port for kore-nonprod, the render refuses and names the variable to set", async () => {
  const message = await refusal({
    ...proxyOn,
    epyc_ingress_node_ports: { "kore-prod": nodePorts["kore-prod"] },
  });
  assert.match(message, /epyc_ingress_node_ports/);
  assert.match(message, /kore-nonprod/);
});

test("every task of the epyc ingress role carries the proxy flag as its when clause, so the flag off runs none", async () => {
  const tasks = await readRepo(
    "infra/hosts/vps/roles/epyc-ingress/tasks/main.yaml",
  );
  const names = tasks.match(/^- name: .+$/gm) ?? [];
  const gates = tasks.match(/^  when: epyc_ingress_proxy \| bool$/gm) ?? [];
  assert.ok(names.length > 0, "the role has no tasks");
  assert.equal(gates.length, names.length);
});
