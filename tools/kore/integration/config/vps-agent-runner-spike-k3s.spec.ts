import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const DEFAULTS_FILE = `${ROLE}/defaults/main.yaml`;
const TASKS_FILE = `${ROLE}/tasks/main.yaml`;
const PLAY_FILE = "infra/hosts/vps/epyc.yaml";
const PLAY_NAME = "Converge the agent runner VM";
const K3S_DEFAULTS = "roles/k3s/defaults/main.yaml";
const FLAG = "agent_runner_spike_k3s";
const FLAG_GUARD = "agent_runner_spike_k3s | bool";
const SNAPSHOT_GUARD = "agent_runner_spike_snapshot | bool";
const ACCESS_GUARD = "agent_runner_spike_access | bool";
const KATA_GUARD = "agent_runner_spike_kata | bool";
const KATA_REMOVE_GUARD = "agent_runner_spike_kata_remove | bool";
const KATA_PRIVILEGED_GUARD = "agent_runner_spike_kata_privileged | bool";
const RUNTIME_GUARDS = ["clh", "dragonball", "runsc"].flatMap((name) => [
  `agent_runner_spike_${name} | bool`,
  `agent_runner_spike_${name}_remove | bool`,
]);
const SMOLVM_GUARD = "agent_runner_spike_smolvm | bool";
const SMOLVM_REMOVE_GUARD = "agent_runner_spike_smolvm_remove | bool";
const AGENT_SANDBOX_GUARD = "agent_runner_spike_agent_sandbox | bool";
const AGENT_SANDBOX_REMOVE_GUARD =
  "agent_runner_spike_agent_sandbox_remove | bool";
const DEVMAPPER_GUARD = "agent_runner_spike_devmapper | bool";
const DEVMAPPER_REMOVE_GUARD = "agent_runner_spike_devmapper_remove | bool";
const FIRECRACKER_GUARD = "agent_runner_spike_firecracker | bool";
const FIRECRACKER_REMOVE_GUARD = "agent_runner_spike_firecracker_remove | bool";
const REMOVAL_GUARD =
  "agent_runner_spike_access_remove | bool and not (agent_runner_spike_access | bool)";
const CLUSTER_CIDR = "agent_runner_spike_cluster_cidr";
const SERVICE_CIDR = "agent_runner_spike_service_cidr";
const INSTALLER_URL =
  "https://raw.githubusercontent.com/k3s-io/k3s/{{ k3s_version | urlencode }}/install.sh";
const INSTALLER_PATH = "/usr/local/lib/k3s-install-{{ k3s_version }}.sh";
const K3S_BINARY = "/usr/local/bin/k3s";
const INSTALLER_EXEC =
  "server --disable traefik --disable servicelb --cluster-cidr {{ agent_runner_spike_cluster_cidr }} --service-cidr {{ agent_runner_spike_service_cidr }} --write-kubeconfig-mode 0600";
const TAKEN_RANGES = ["10.80.0.0/22", "172.16.0.0/12", "192.168.0.0/16"];

interface Task {
  readonly name?: string;
  readonly when?: string | readonly string[];
  readonly "ansible.builtin.get_url"?: {
    readonly url?: string;
    readonly dest?: string;
    readonly checksum?: string;
    readonly owner?: string;
    readonly group?: string;
    readonly mode?: string;
  };
  readonly "ansible.builtin.command"?: {
    readonly cmd?: string;
    readonly creates?: string;
  };
  readonly environment?: Readonly<Record<string, string>>;
}

interface Play {
  readonly name?: string;
  readonly vars_files?: readonly string[];
}

interface Range {
  readonly first: number;
  readonly last: number;
}

async function readYaml(path: string): Promise<unknown> {
  const root = await findRoot();
  return parse(await readFile(join(root, path), "utf8"));
}

function mapping(value: unknown, file: string): Record<string, unknown> {
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${file} must hold a YAML mapping of role variables`,
  );
  return value as Record<string, unknown>;
}

function listOf<Item>(value: unknown, file: string): Item[] {
  assert.ok(
    Array.isArray(value),
    `${file} must hold a YAML list, with one item per line that starts with a dash`,
  );
  return value as Item[];
}

function playNamed(plays: readonly Play[]): Play {
  const target = plays.filter((play) => play.name === PLAY_NAME);
  assert.equal(
    target.length,
    1,
    `${PLAY_FILE} needs exactly one play named "${PLAY_NAME}"`,
  );
  return target[0] as Play;
}

function installTask(tasks: readonly Task[]): Task {
  const task = tasks.find(
    (candidate) => candidate.environment?.INSTALL_K3S_VERSION !== undefined,
  );
  assert.ok(
    task,
    `${TASKS_FILE} needs one task that runs the k3s installer with INSTALL_K3S_VERSION in its environment`,
  );
  return task;
}

function fetchTask(tasks: readonly Task[]): Task {
  const task = tasks.find(
    (candidate) => candidate["ansible.builtin.get_url"] !== undefined,
  );
  assert.ok(
    task,
    `${TASKS_FILE} needs one task that fetches the installer with ansible.builtin.get_url`,
  );
  return task;
}

function cidrOf(defaults: Record<string, unknown>, name: string): Range {
  const value = defaults[name];
  assert.ok(
    typeof value === "string" && /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(value),
    `${DEFAULTS_FILE} needs ${name} as an IPv4 CIDR such as 10.242.0.0/16, not ${JSON.stringify(value)}`,
  );
  const [address, prefix] = value.split("/") as [string, string];
  const start = address
    .split(".")
    .map(Number)
    .reduce((total, octet) => total * 256 + octet, 0);
  const size = 2 ** (32 - Number(prefix));
  return { first: start, last: start + size - 1 };
}

function overlaps(one: Range, other: Range): boolean {
  return one.first <= other.last && other.first <= one.last;
}

test("the flag agent_runner_spike_k3s is false by default", async () => {
  const defaults = mapping(await readYaml(DEFAULTS_FILE), DEFAULTS_FILE);
  assert.equal(defaults[FLAG], false);
});

test("the install task has the guard when: agent_runner_spike_k3s | bool", async () => {
  const tasks = listOf<Task>(await readYaml(TASKS_FILE), TASKS_FILE);
  assert.equal(installTask(tasks).when, FLAG_GUARD);
});

test("the installer is fetched with get_url and the checksum k3s_installer_sha256, and runs at k3s_version", async () => {
  const tasks = listOf<Task>(await readYaml(TASKS_FILE), TASKS_FILE);
  const fetch = fetchTask(tasks);
  assert.equal(fetch.when, FLAG_GUARD);
  assert.equal(fetch["ansible.builtin.get_url"]?.url, INSTALLER_URL);
  assert.equal(
    fetch["ansible.builtin.get_url"]?.checksum,
    "sha256:{{ k3s_installer_sha256 }}",
  );
  const install = installTask(tasks);
  assert.equal(install["ansible.builtin.command"]?.cmd, INSTALLER_PATH);
  assert.equal(
    install["ansible.builtin.command"]?.creates,
    K3S_BINARY,
    `${TASKS_FILE} needs creates: ${K3S_BINARY} on the install task, so a retry does not reinstall k3s`,
  );
  assert.equal(install.environment?.INSTALL_K3S_VERSION, "{{ k3s_version }}");
  assert.equal(fetch["ansible.builtin.get_url"]?.dest, INSTALLER_PATH);
  const plays = listOf<Play>(await readYaml(PLAY_FILE), PLAY_FILE);
  assert.ok(
    playNamed(plays).vars_files?.includes(K3S_DEFAULTS),
    `add "${K3S_DEFAULTS}" to vars_files of the play "${PLAY_NAME}" in ${PLAY_FILE}, so k3s_version and k3s_installer_sha256 are set`,
  );
});

test("the options disable traefik and servicelb and write the kubeconfig with mode 0600", async () => {
  const tasks = listOf<Task>(await readYaml(TASKS_FILE), TASKS_FILE);
  assert.equal(
    installTask(tasks).environment?.INSTALL_K3S_EXEC,
    INSTALLER_EXEC,
  );
});

test("the install task sets INSTALL_K3S_SYMLINK to skip", async () => {
  const tasks = listOf<Task>(await readYaml(TASKS_FILE), TASKS_FILE);
  assert.equal(
    installTask(tasks).environment?.INSTALL_K3S_SYMLINK,
    "skip",
    `${TASKS_FILE} needs INSTALL_K3S_SYMLINK: skip in the environment of the install task, so a later install makes no symlink to kubectl`,
  );
});

function guardOf(task: Task): string {
  const when = typeof task.when === "string" ? task.when : task.when?.[0];
  return when ?? "";
}

test("with every variable at its default, no task creates anything", async () => {
  const defaults = mapping(await readYaml(DEFAULTS_FILE), DEFAULTS_FILE);
  assert.equal(defaults[FLAG], false);
  assert.equal(defaults["agent_runner_spike_snapshot"], false);
  const tasks = listOf<Task>(await readYaml(TASKS_FILE), TASKS_FILE);
  assert.ok(tasks.length > 0, `${TASKS_FILE} needs at least one task`);
  const guards = [
    FLAG_GUARD,
    SNAPSHOT_GUARD,
    ACCESS_GUARD,
    KATA_GUARD,
    KATA_REMOVE_GUARD,
    KATA_PRIVILEGED_GUARD,
    ...RUNTIME_GUARDS,
    SMOLVM_GUARD,
    SMOLVM_REMOVE_GUARD,
    AGENT_SANDBOX_GUARD,
    AGENT_SANDBOX_REMOVE_GUARD,
    DEVMAPPER_GUARD,
    DEVMAPPER_REMOVE_GUARD,
    FIRECRACKER_GUARD,
    FIRECRACKER_REMOVE_GUARD,
    "agent_runner_spike_writer_image | bool",
    "agent_runner_spike_writer_image_remove | bool",
    "agent_runner_spike_krun | bool",
    "agent_runner_spike_krun_remove | bool",
    "agent_runner_spike_uidmap | bool",
    "agent_runner_spike_uidmap_remove | bool",
    "agent_runner_spike_lever_reclaim_memory | bool",
    "agent_runner_spike_max_pods | bool",
    "agent_runner_spike_max_pods_remove | bool",
  ];
  for (const task of tasks) {
    assert.ok(
      guards.includes(guardOf(task)) || guardOf(task).startsWith(REMOVAL_GUARD),
      `task "${task.name}" needs the guard of one of the role's variables, ${guards.join(" or ")}, or the removal guard ${REMOVAL_GUARD}, so the default false skips it`,
    );
  }
});

test("the two CIDRs do not overlap 10.80.0.0/22, 172.16.0.0/12 or 192.168.0.0/16, and do not overlap each other", async () => {
  const defaults = mapping(await readYaml(DEFAULTS_FILE), DEFAULTS_FILE);
  const cluster = cidrOf(defaults, CLUSTER_CIDR);
  const service = cidrOf(defaults, SERVICE_CIDR);
  for (const taken of TAKEN_RANGES) {
    const takenRange = cidrOf({ taken }, "taken");
    assert.ok(
      !overlaps(cluster, takenRange),
      `${CLUSTER_CIDR} in ${DEFAULTS_FILE} overlaps ${taken}; choose a range that no host network uses`,
    );
    assert.ok(
      !overlaps(service, takenRange),
      `${SERVICE_CIDR} in ${DEFAULTS_FILE} overlaps ${taken}; choose a range that no host network uses`,
    );
  }
  assert.ok(
    !overlaps(cluster, service),
    `${CLUSTER_CIDR} and ${SERVICE_CIDR} in ${DEFAULTS_FILE} overlap each other; give each its own range`,
  );
});
