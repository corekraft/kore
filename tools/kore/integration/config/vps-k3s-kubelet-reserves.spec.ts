import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { flagEntry, findRoot, loadRepository } from "../../src/config/index.js";

// Docs: docs/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md
// and docs/decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function readRole(path: string): Promise<string> {
  return readRoot(join("infra/hosts/vps/roles/k3s", path));
}

/** The text of one task, from its name line to the next task. */
function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, `task "${name}" exists`);
  return block;
}

/** The kubelet's own memory floor is the one number the role names: kubelet's default, not an overlay figure. */
const KUBELET_DEFAULT_FLOOR_LINE =
  /^k3s_kubelet_default_memory_floor_mib: 100$/m;

test("the kubelet settings come from the vps overlay's cluster.kubelet and the k3s-kubelet-reserves flag, so the role holds no second copy of either", async () => {
  const defaults = await readRole("defaults/main.yaml");
  assert.match(
    defaults,
    /^k3s_kubelet: "\{\{ k3s_vps_environment\.cluster\.kubelet \| default\(\{\}, true\) \}\}"$/m,
  );
  assert.match(
    defaults,
    /^k3s_kubelet_reserves: "\{\{ k3s_vps_environment\.features\['k3s-kubelet-reserves'\] \| default\(false\) \}\}"$/m,
  );
  assert.match(defaults, KUBELET_DEFAULT_FLOOR_LINE);
  for (const path of [
    "defaults/main.yaml",
    "tasks/main.yaml",
    "templates/config.yaml.j2",
  ]) {
    // No overlay figure is typed into the role: a quantity such as 1Gi, 500m or 10% would be a second copy.
    const text = (await readRole(path)).replace(KUBELET_DEFAULT_FLOOR_LINE, "");
    assert.doesNotMatch(text, /\b\d+(\.\d+)?(m|Mi|Gi|Ti|Ki|%)\b/, path);
  }
});

test("k3s-kubelet-reserves is off in vps and managed-example, absent from local, and listed in the flag manifest for those two environments only", async () => {
  for (const name of ["managed-example", "vps"]) {
    const { environment, flags } = await loadRepository(name);
    assert.equal(environment.features?.["k3s-kubelet-reserves"], false, name);
    const entry = flagEntry(flags, "k3s-kubelet-reserves");
    assert.ok(entry, "the manifest has an entry for the flag");
    assert.equal(entry.kind, "environment");
    assert.deepEqual([...entry.applies].sort(), ["managed-example", "vps"]);
  }
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.["k3s-kubelet-reserves"], undefined);
});

test("with the flag off the config template renders exactly today's file: every kubelet argument sits inside one flag-gated block after the existing lines", async () => {
  const template = await readRole("templates/config.yaml.j2");
  const gate = "{% if k3s_kubelet_reserves | bool %}";
  assert.equal(template.split(gate).length, 2, "one flag gate");
  const [before = "", rest = ""] = template.split(gate);
  assert.equal(
    before,
    [
      "# Managed by infra/hosts/vps (Ansible). Edits here are overwritten.",
      "node-name: {{ inventory_hostname }}",
      'write-kubeconfig-mode: "0600"',
      "# Kore brings its own gateway; one owner per resource.",
      "disable:",
      "  - traefik",
      "  - servicelb",
      "# The API is reached over the tailnet only; the firewall drops 6443 publicly.",
      "tls-san:",
      "  - {{ inventory_hostname }}",
      "  - {{ ansible_facts['tailscale0']['ipv4']['address'] }}",
      "secrets-encryption: true",
      "",
    ].join("\n"),
  );
  // The gate closes on its own line; the eviction loop carries an inner endif beside a comma.
  const block = rest.split("\n{% endif %}")[0] ?? "";
  assert.match(block, /^kubelet-arg:$/m);
  for (const line of [
    /^ {2}- "kube-reserved=cpu=\{\{ k3s_kubelet\.kubeReserved\.cpu \}\},memory=\{\{ k3s_kubelet\.kubeReserved\.memory \}\}"$/m,
    /^ {2}- "system-reserved=cpu=\{\{ k3s_kubelet\.systemReserved\.cpu \}\},memory=\{\{ k3s_kubelet\.systemReserved\.memory \}\}"$/m,
    /^ {2}- "image-gc-high-threshold=\{\{ k3s_kubelet\.imageGCHighThresholdPercent \}\}"$/m,
    /^ {2}- "image-gc-low-threshold=\{\{ k3s_kubelet\.imageGCLowThresholdPercent \}\}"$/m,
    /^ {2}- "shutdown-grace-period=\{\{ k3s_kubelet\.shutdownGracePeriod \}\}"$/m,
    /^ {2}- "shutdown-grace-period-critical-pods=\{\{ k3s_kubelet\.shutdownGracePeriodCriticalPods \}\}"$/m,
  ]) {
    assert.match(block, line);
  }
});

test("the eviction signals are written together in one eviction-hard argument, from one list that skips a signal the overlay leaves out", async () => {
  const defaults = await readRole("defaults/main.yaml");
  const signals = [
    "memory.available",
    "nodefs.available",
    "nodefs.inodesFree",
    "imagefs.available",
    "imagefs.inodesFree",
  ];
  const listed = [...defaults.matchAll(/^ {2}- signal: (\S+)$/gm)].map(
    (match) => match[1],
  );
  assert.deepEqual(listed, signals);
  const template = await readRole("templates/config.yaml.j2");
  assert.match(
    template,
    /^ {2}- "eviction-hard=\{% for item in k3s_kubelet_eviction if item\.value \| string \| length > 0 %\}\{\{ item\.signal \}\}<\{\{ item\.value \}\}\{% if not loop\.last %\},\{% endif %\}\{% endfor %\}"$/m,
  );
});

test("with the flag on and a figure absent, the role stops before it writes the config and names each overlay field it lacks", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const check = taskBlock(
    tasks,
    "Refuse kubelet reserves the overlay does not declare",
  );
  assert.match(check, /^ {2}when: k3s_kubelet_reserves \| bool$/m);
  assert.match(check, /loop: "\{\{ k3s_kubelet_figures \}\}"/);
  assert.match(check, /fail_msg:\s+"\{\{ item\.name \}\} is not set/);
  assert.match(check, /\(#1542\)/);
  // The check runs before the config is written, so a refusal leaves the file as it was.
  assert.ok(
    tasks.indexOf(
      "- name: Refuse kubelet reserves the overlay does not declare\n",
    ) < tasks.indexOf("- name: Configure k3s\n"),
  );
});

test("with the flag on, both kubelet checks run before the role touches the host: the volume, its mount and /etc/rancher/k3s come after, so a refusal changes nothing", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const firstHostChange = tasks.indexOf("- name: Read the k3s data volume\n");
  assert.ok(firstHostChange >= 0, "the role starts with the data volume");
  for (const name of [
    "Refuse kubelet reserves the overlay does not declare",
    "Refuse an eviction floor at or below the kubelet default",
  ]) {
    assert.ok(
      tasks.indexOf(`- name: ${name}\n`) < firstHostChange,
      `"${name}" runs before the data volume is read`,
    );
  }
});

test("the figures the check reads are every field the flag needs, each named by its path; imagefs inodes free is optional", async () => {
  const defaults = await readRole("defaults/main.yaml");
  for (const field of [
    "cluster.kubelet.kubeReserved.cpu",
    "cluster.kubelet.kubeReserved.memory",
    "cluster.kubelet.systemReserved.cpu",
    "cluster.kubelet.systemReserved.memory",
    "cluster.kubelet.evictionHard.memory",
    "cluster.kubelet.evictionHard.nodefsAvailable",
    "cluster.kubelet.evictionHard.nodefsInodesFree",
    "cluster.kubelet.evictionHard.imagefsAvailable",
    "cluster.kubelet.imageGCHighThresholdPercent",
    "cluster.kubelet.imageGCLowThresholdPercent",
    "cluster.kubelet.shutdownGracePeriod",
    "cluster.kubelet.shutdownGracePeriodCriticalPods",
  ]) {
    assert.match(
      defaults,
      new RegExp(`name: ${field.replace(/\./g, "\\.")}\n`),
      field,
    );
  }
  assert.doesNotMatch(
    defaults,
    /name: cluster\.kubelet\.evictionHard\.imagefsInodesFree\n/,
  );
});

test("with the flag on, the memory eviction floor must sit above kubelet's default of 100Mi, and the role refuses one that does not, before it writes the config", async () => {
  const defaults = await readRole("defaults/main.yaml");
  assert.match(defaults, KUBELET_DEFAULT_FLOOR_LINE);
  const tasks = await readRole("tasks/main.yaml");
  const floor = taskBlock(
    tasks,
    "Refuse an eviction floor at or below the kubelet default",
  );
  assert.match(floor, /^ {2}when: k3s_kubelet_reserves \| bool$/m);
  assert.match(floor, /k3s_kubelet_default_memory_floor_mib/);
  assert.match(floor, /regex_search/);
  assert.ok(
    tasks.indexOf(
      "- name: Refuse an eviction floor at or below the kubelet default\n",
    ) < tasks.indexOf("- name: Configure k3s\n"),
  );
});

test("the environment schema declares every kubelet field the role reads, and the eviction signals it may set, so an overlay that sets one validates", async () => {
  interface SchemaNode {
    properties?: Record<string, SchemaNode>;
  }
  const schema: { properties: { cluster: SchemaNode } } = JSON.parse(
    await readRoot("infra/environments/schema.json"),
  );
  const kubelet =
    schema.properties.cluster.properties?.kubelet?.properties ?? {};
  assert.deepEqual(Object.keys(kubelet).sort(), [
    "evictionHard",
    "imageGCHighThresholdPercent",
    "imageGCLowThresholdPercent",
    "kubeReserved",
    "shutdownGracePeriod",
    "shutdownGracePeriodCriticalPods",
    "systemReserved",
  ]);
  assert.deepEqual(Object.keys(kubelet.evictionHard?.properties ?? {}).sort(), [
    "imagefsAvailable",
    "imagefsInodesFree",
    "memory",
    "nodefsAvailable",
    "nodefsInodesFree",
  ]);
});

test("the overlay declares no kubelet figure yet: the measurement (#1542) fills them, and this change invents none", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.cluster?.kubelet, undefined);
});
