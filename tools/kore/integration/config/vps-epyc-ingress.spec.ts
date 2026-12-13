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
const nodePorts = { "kore-prod": 30444, "kore-nonprod": 31444 };
const proxyOn = {
  epyc_ingress_proxy: true,
  epyc_ingress_public_interface: publicInterface,
  epyc_ingress_node_ports: nodePorts,
};
const sniOn = { ...proxyOn, epyc_ingress_sni_routes_flag: true };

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

test("the role's SNI routes are an ordered list of exact names and suffixes, and the old map is gone", async () => {
  const defaults = await readRepo(
    "infra/hosts/vps/roles/epyc-ingress/defaults/main.yaml",
  );
  assert.match(defaults, /^epyc_ingress_sni_routes:$/m);
  assert.doesNotMatch(defaults, /epyc_ingress_routes/);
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

test("the kore-epyc play reads the epyc-ingress-play-vars feature into the play's flag", async () => {
  const [koreEpycPlay] = (await readRepo("infra/hosts/vps/epyc.yaml")).split(
    "- name: Converge the k3s VMs",
  );
  assert.match(
    koreEpycPlay ?? "",
    /^ {4}epyc_ingress_play_vars_flag: >-\n {6}\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/prod\/environment\.yaml'\)\n {6}\| from_yaml\)\.features\['epyc-ingress-play-vars'\] \| default\(false\) \}\}$/m,
  );
});

test("the kore-epyc play sets the ingress and network public interfaces and the ingress node ports only while the play-vars flag is true", async () => {
  const [koreEpycPlay] = (await readRepo("infra/hosts/vps/epyc.yaml")).split(
    "- name: Converge the k3s VMs",
  );
  assert.match(
    koreEpycPlay ?? "",
    /^ {2}pre_tasks:\n {4}- name: .+\n {6}ansible\.builtin\.set_fact:\n {8}epyc_network_public_interface: "\{\{ ansible_facts\['default_ipv4'\]\['interface'\] \}\}"\n {8}epyc_ingress_public_interface: "\{\{ ansible_facts\['default_ipv4'\]\['interface'\] \}\}"\n {8}epyc_ingress_node_ports:\n {10}kore-prod: "\{\{ .*port-table\.yaml.*external-gateway-https.*\}\}"\n {10}kore-nonprod: "\{\{ .*port-table\.yaml.*external-gateway-https.*\}\}"\n {6}when: epyc_ingress_play_vars_flag \| bool$/m,
  );
});

test("the epyc-ingress-play-vars feature is true in the prod overlay, and the flag catalog applies it to prod only", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.features?.["epyc-ingress-play-vars"], true);
  const catalog: {
    flags: { name: string; kind: string; applies: string[] }[];
  } = JSON.parse(await readRepo("infra/catalog/flags.yaml"));
  const entry = catalog.flags.find(
    ({ name }) => name === "epyc-ingress-play-vars",
  );
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["prod"]);
});

test("the epyc-ingress-proxy feature is on in the prod overlay, and the flag catalog applies it to prod only", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.features?.["epyc-ingress-proxy"], true);
  const catalog: { flags: { name: string; applies: string[] }[] } = JSON.parse(
    await readRepo("infra/catalog/flags.yaml"),
  );
  const entry = catalog.flags.find(({ name }) => name === "epyc-ingress-proxy");
  assert.deepEqual(entry?.applies, ["prod"]);
});

test("with the proxy flag off, the render writes no HAProxy config", async () => {
  assert.equal(await renderIngress({}), null);
});

test("the role's SNI flag is in its defaults and is false, so suffix routes wait for it", async () => {
  const defaults = await readRepo(
    "infra/hosts/vps/roles/epyc-ingress/defaults/main.yaml",
  );
  assert.match(defaults, /^epyc_ingress_sni_routes_flag: false$/m);
});

test("the prod overlay's epyc-ingress-sni-routes flag is true, and the flag catalog applies it to prod only", async () => {
  const { environment } = await loadRepository("prod");
  assert.equal(environment.features?.["epyc-ingress-sni-routes"], true);
  const catalog: { flags: { name: string; applies: string[] }[] } = JSON.parse(
    await readRepo("infra/catalog/flags.yaml"),
  );
  const entry = catalog.flags.find(
    ({ name }) => name === "epyc-ingress-sni-routes",
  );
  assert.deepEqual(entry?.applies, ["prod"]);
});

test("the kore-epyc play reads the epyc-ingress-sni-routes feature into the role's SNI flag", async () => {
  const [koreEpycPlay] = (await readRepo("infra/hosts/vps/epyc.yaml")).split(
    "- name: Converge the k3s VMs",
  );
  assert.match(
    koreEpycPlay ?? "",
    /^ {4}epyc_ingress_sni_routes_flag: >-\n {6}\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/prod\/environment\.yaml'\)\n {6}\| from_yaml\)\.features\['epyc-ingress-sni-routes'\] \| default\(false\) \}\}$/m,
  );
});

test("with the SNI flag off, the exact names route to kore-prod and no suffix rule renders", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(
    rendered,
    "use_backend kore-prod-https if { req.ssl_sni -i undercurrent.platform.corekraft.ca }",
  );
  assertRule(
    rendered,
    "use_backend kore-prod-https if { req.ssl_sni -i keycloak.platform.corekraft.ca }",
  );
  assert.doesNotMatch(rendered, /-m end/);
});

test("the prod overlay's epyc-ingress-proxy flag is true, so the proxy renders its HAProxy config", async () => {
  const { environment } = await loadRepository("prod");
  const overlayValue = environment.features?.["epyc-ingress-proxy"];
  assert.equal(overlayValue, true);
  assert.notEqual(
    await renderIngress({ ...proxyOn, epyc_ingress_proxy: overlayValue }),
    null,
  );
});

test("with the proxy flag on, the proxy listens on TCP 443 of the public interface only", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(rendered, `bind :443 interface ${publicInterface}`);
  assert.doesNotMatch(rendered, /^\s*bind (?!:443 interface )/m);
});

test("with the proxy flag on, TCP 80 is refused: the render opens no listener on port 80 and routes no Host header", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assert.doesNotMatch(rendered, /bind :80\b/);
  assert.doesNotMatch(rendered, /hdr\(host\)/);
});

test("with the proxy flag on, a host name in neither suffix gets no route, so its connection closes", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assert.doesNotMatch(rendered, /default_backend/);
});

test("with the proxy flag on, each exact name routes by its SNI to kore-prod", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(
    rendered,
    "use_backend kore-prod-https if { req.ssl_sni -i undercurrent.platform.corekraft.ca }",
  );
  assertRule(
    rendered,
    "use_backend kore-prod-https if { req.ssl_sni -i keycloak.platform.corekraft.ca }",
  );
});

test("with the proxy flag on, every name under platform.corekraft.ca routes by suffix to kore-prod", async () => {
  const rendered = (await renderIngress(sniOn)) ?? "";
  assertRule(
    rendered,
    "use_backend kore-prod-https if { req.ssl_sni -i -m end .platform.corekraft.ca }",
  );
});

test("with the proxy flag on, every name under platform.nonprod.corekraft.ca routes by suffix to kore-nonprod", async () => {
  const rendered = (await renderIngress(sniOn)) ?? "";
  assertRule(
    rendered,
    "use_backend kore-nonprod-https if { req.ssl_sni -i -m end .platform.nonprod.corekraft.ca }",
  );
});

test("with the proxy flag on, an exact name is tested before the suffix that contains it, so the first matching rule wins", async () => {
  const rules = rulesOf((await renderIngress(sniOn)) ?? "");
  const exact = rules.indexOf(
    "use_backend kore-prod-https if { req.ssl_sni -i undercurrent.platform.corekraft.ca }",
  );
  const suffix = rules.indexOf(
    "use_backend kore-prod-https if { req.ssl_sni -i -m end .platform.corekraft.ca }",
  );
  assert.ok(exact >= 0, "the exact name has no rule");
  assert.ok(suffix >= 0, "the suffix has no rule");
  assert.ok(exact < suffix, "the exact name's rule comes after the suffix's");
});

test("with the proxy flag on, a suffix match starts at a dot, so a name that only ends in the same letters gets no route", async () => {
  const rendered = (await renderIngress(sniOn)) ?? "";
  assert.doesNotMatch(rendered, /-m end platform\.corekraft\.ca\b/);
});

test("with the proxy flag on, TCP 443 routes to each cluster's Gateway HTTPS node port", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  assertRule(
    rendered,
    `server kore-prod ${prodAddress}:${nodePorts["kore-prod"]}`,
  );
  assertRule(
    rendered,
    `server kore-nonprod ${nonprodAddress}:${nodePorts["kore-nonprod"]}`,
  );
});

test("with the proxy flag on, a host name never reaches the other cluster's VM", async () => {
  const rendered = (await renderIngress(proxyOn)) ?? "";
  const prodServers = rulesOf(rendered).filter((line) =>
    line.startsWith("server kore-prod "),
  );
  assert.deepEqual(prodServers, [
    `server kore-prod ${prodAddress}:${nodePorts["kore-prod"]}`,
  ]);
});

test("with the proxy flag on and no public interface, the render refuses and names the variable to set", async () => {
  const message = await refusal({
    epyc_ingress_proxy: true,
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
