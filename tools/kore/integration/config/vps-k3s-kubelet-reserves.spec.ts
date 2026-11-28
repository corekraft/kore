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

test("the kubelet reserves come from the vps overlay's cluster.kubelet and the k3s-kubelet-reserves flag, so the role holds no second copy of either", async () => {
  const defaults = await readRole("defaults/main.yaml");
  assert.match(
    defaults,
    /^k3s_kubelet: "\{\{ k3s_vps_environment\.cluster\.kubelet \| default\(\{\}, true\) \}\}"$/m,
  );
  assert.match(
    defaults,
    /^k3s_kubelet_reserves: "\{\{ k3s_vps_environment\.features\['k3s-kubelet-reserves'\] \| default\(false\) \}\}"$/m,
  );
  for (const path of [
    "defaults/main.yaml",
    "tasks/main.yaml",
    "templates/config.yaml.j2",
  ]) {
    // No figure is typed into the role: a quantity such as 1Gi or 500m would be a second copy.
    assert.doesNotMatch(
      await readRole(path),
      /\b\d+(\.\d+)?(m|Mi|Gi|Ti|Ki)\b/,
      path,
    );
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

test("with the flag off the config template renders exactly today's file: the kubelet arguments sit inside one flag-gated block after the existing lines", async () => {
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
  const block = rest.split("{% endif %}")[0] ?? "";
  assert.match(block, /^kubelet-arg:$/m);
  assert.match(
    block,
    /^ {2}- "kube-reserved=cpu=\{\{ k3s_kubelet\.kubeReserved\.cpu \}\},memory=\{\{ k3s_kubelet\.kubeReserved\.memory \}\}"$/m,
  );
  assert.match(
    block,
    /^ {2}- "system-reserved=cpu=\{\{ k3s_kubelet\.systemReserved\.cpu \}\},memory=\{\{ k3s_kubelet\.systemReserved\.memory \}\}"$/m,
  );
});

test("with the flag on and a figure absent, the role stops before it writes the config and names the overlay field it lacks", async () => {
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

test("the figures the check reads are the four reserve fields of the overlay, each named by its path", async () => {
  const defaults = await readRole("defaults/main.yaml");
  for (const field of [
    "cluster.kubelet.kubeReserved.cpu",
    "cluster.kubelet.kubeReserved.memory",
    "cluster.kubelet.systemReserved.cpu",
    "cluster.kubelet.systemReserved.memory",
  ]) {
    assert.match(
      defaults,
      new RegExp(`name: ${field.replace(/\./g, "\\.")}\n`),
      field,
    );
  }
});

test("the overlay declares no kubelet figure yet: the measurement (#1542) fills them, and this change invents none", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.cluster?.kubelet, undefined);
});
