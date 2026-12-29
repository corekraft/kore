import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

function playsOf(text: string): string[] {
  return ("\n" + text).split("\n- name: ").slice(1);
}

function vmPlay(playbook: string): string {
  const play = playsOf(playbook).find((block) =>
    /^ {2}hosts: kore-prod:kore-nonprod$/m.test(block),
  );
  assert.ok(play, "a play converges kore-prod and kore-nonprod");
  return play;
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, `task "${name}" exists`);
  return block;
}

const VOLUME_TASKS = [
  "Read the k3s data volume",
  "Create the k3s data volume",
  "Read the k3s data volume's filesystem",
  "Format the k3s data volume",
  "Mount the k3s data volume at boot",
  "Mount the k3s data volume",
];

test("the k3s role runs only in the play for kore-prod and kore-nonprod, and in no other play of the playbook", async () => {
  const playbook = await readRoot("infra/hosts/vps/epyc.yaml");
  const withRole = playsOf(playbook).filter((block) =>
    /^\s+- (k3s|role: k3s)$/m.test(block),
  );
  assert.equal(withRole.length, 1);
  assert.match(withRole[0] ?? "", /^ {2}hosts: kore-prod:kore-nonprod$/m);
});

test("the playbook never names ns511389, the host of kore-vps", async () => {
  assert.doesNotMatch(await readRoot("infra/hosts/vps/epyc.yaml"), /ns511389/);
  assert.doesNotMatch(
    await readRoot("infra/hosts/vps/inventory.yaml"),
    /ns511389/,
  );
});

test("the VM play turns off the kore-vps settings the role would read from the vps overlay or the host, and sets no kore-vps value", async () => {
  const play = vmPlay(await readRoot("infra/hosts/vps/epyc.yaml"));
  for (const line of [
    /^ {4}k3s_data_volume: false$/m,
    /^ {4}k3s_registry_trust: false$/m,
    /^ {4}k3s_upgrade_window: false$/m,
    /^ {4}k3s_kubelet_reserves: false$/m,
    /^ {4}kore_host_ports_flag: false$/m,
  ]) {
    assert.match(play, line);
  }
  assert.doesNotMatch(play, /kore-vps/);
});

test("the VM play leaves the packaged add-ons to the vps overlay, as kore-vps has them", async () => {
  const play = vmPlay(await readRoot("infra/hosts/vps/epyc.yaml"));
  assert.doesNotMatch(play, /k3s_packaged_addons_off/);
});

test("the VM play holds the k3s maintenance window of every Sunday at 03:00 UTC, marked confirmed as the owner answered, and no day of the month", async () => {
  const play = vmPlay(await readRoot("infra/hosts/vps/epyc.yaml"));
  assert.match(
    play,
    /^ {4}k3s_maintenance_window:\n {6}weekday: sunday\n {6}hour_utc: 3\n {6}confirmed: true$/m,
  );
  assert.doesNotMatch(play, /day_of_month/);
  assert.match(play, /^ {4}k3s_upgrade_window: false$/m);
});

test("each VM's context and kubeconfig file come from its own inventory name, so kore-prod and kore-nonprod never share a context", async () => {
  const play = vmPlay(await readRoot("infra/hosts/vps/epyc.yaml"));
  assert.match(play, /^ {4}k3s_context: "\{\{ inventory_hostname \}\}"$/m);
  assert.match(
    play,
    /^ {4}k3s_controller_kubeconfig: "~\/\.kube\/\{\{ inventory_hostname \}\}\.yaml"$/m,
  );
});

test("each VM's API is reached, named and bound at its own address, never a tailnet name or the open internet", async () => {
  const play = vmPlay(await readRoot("infra/hosts/vps/epyc.yaml"));
  for (const line of [
    /^ {4}k3s_api_host: "\{\{ ansible_host \}\}"$/m,
    /^ {4}k3s_tls_san_address: "\{\{ ansible_host \}\}"$/m,
    /^ {4}k3s_bind_address: "\{\{ ansible_host \}\}"$/m,
  ]) {
    assert.match(play, line);
  }
});

test("the role's defaults still name kore-vps as the context and the kubeconfig file, and keep its tailnet TLS name", async () => {
  const defaults = await readRoot(
    "infra/hosts/vps/roles/k3s/defaults/main.yaml",
  );
  assert.match(defaults, /^k3s_context: kore-vps$/m);
  assert.match(
    defaults,
    /^k3s_controller_kubeconfig: ~\/\.kube\/kore-vps\.yaml$/m,
  );
  assert.match(
    defaults,
    /^k3s_tls_san_address: "\{\{ ansible_facts\['tailscale0'\]\['ipv4'\]\['address'\] \}\}"$/m,
  );
  assert.match(defaults, /^k3s_data_volume: true$/m);
  assert.match(defaults, /^k3s_api_host: "\{\{ inventory_hostname \}\}"$/m);
  assert.match(defaults, /^k3s_bind_address: ""$/m);
});

test("with the volume off, the role reads, creates, formats and mounts no logical volume, so a VM with no volume group runs them not at all", async () => {
  const tasks = await readRoot("infra/hosts/vps/roles/k3s/tasks/main.yaml");
  for (const name of VOLUME_TASKS) {
    assert.match(
      taskBlock(tasks, name),
      /^ {2}when: k3s_data_volume \| bool( and |$)/m,
      name,
    );
  }
});

test("the kubeconfig the role writes names the API host, so a VM's file points at its own address and not at the inventory name", async () => {
  const tasks = await readRoot("infra/hosts/vps/roles/k3s/tasks/main.yaml");
  const write = taskBlock(tasks, "Write the kubeconfig on the controller");
  assert.match(write, /'https:\/\/' ~ k3s_api_host ~ ':6443'/);
  assert.doesNotMatch(write, /'https:\/\/' ~ inventory_hostname/);
});

const KUBECONFIG_TASKS = [
  "Read the cluster kubeconfig",
  "Write the kubeconfig on the controller",
];

const REGISTRY_TASKS = [
  "Look for the registry's TLS Secret on the cluster",
  "Read the registry's public CA from the cluster",
  "Refuse a registry CA that is not a bare certificate",
  "Install the registry's public CA on the node",
];

test("each task that reads or writes the kubeconfig sets no_log and diff false, so the role prints no key or token", async () => {
  const tasks = await readRoot("infra/hosts/vps/roles/k3s/tasks/main.yaml");
  for (const name of KUBECONFIG_TASKS) {
    const block = taskBlock(tasks, name);
    assert.match(block, /^ {2}no_log: true$/m, name);
    assert.match(block, /^ {2}diff: false$/m, name);
  }
});

test("each task that reads a registry Secret or its CA sets diff false and not no_log, so an assert or kubectl error still names its cause", async () => {
  const tasks = await readRoot("infra/hosts/vps/roles/k3s/tasks/main.yaml");
  for (const name of REGISTRY_TASKS) {
    const block = taskBlock(tasks, name);
    assert.match(block, /^ {2}diff: false$/m, name);
    assert.doesNotMatch(block, /^ {2}no_log:/m, name);
  }
});

test("the config names the TLS address through its variable and binds the API only when a bind address is set, so kore-vps's file keeps no bind line", async () => {
  const template = await readRoot(
    "infra/hosts/vps/roles/k3s/templates/config.yaml.j2",
  );
  assert.match(template, /^ {2}- \{\{ k3s_tls_san_address \}\}$/m);
  assert.doesNotMatch(template, /ansible_facts\['tailscale0'\]/);
  assert.match(
    template,
    /\{% if k3s_bind_address \| length > 0 %\}\nbind-address: \{\{ k3s_bind_address \}\}\n\{% endif %\}/,
  );
});
