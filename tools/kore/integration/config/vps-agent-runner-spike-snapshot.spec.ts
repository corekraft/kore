import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const PLAY_FILE = "infra/hosts/vps/epyc.yaml";
const PLAY_NAME = "Converge the agent runner VM";
const ROLE_NAME = "agent-runner-spike";
const SNAPSHOT_DIR_VARIABLE = "{{ agent_runner_spike_snapshot_dir }}";
const GUARD = "agent_runner_spike_snapshot | bool";
const K3S_GUARD = "agent_runner_spike_k3s | bool";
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

interface Task {
  readonly name?: string;
  readonly when?: string | readonly string[];
  readonly "ansible.builtin.file"?: {
    readonly path?: string;
    readonly state?: string;
    readonly owner?: string;
    readonly group?: string;
    readonly mode?: string;
  };
}

interface Play {
  readonly name?: string;
  readonly roles?: readonly (string | { readonly role: string })[];
}

async function readYaml(path: string): Promise<unknown> {
  const root = await findRoot();
  return parse(await readFile(join(root, path), "utf8"));
}

function mapping(value: unknown, file: string): Record<string, unknown> {
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${file} must hold a YAML mapping of role variables or a YAML list`,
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

function roleName(role: string | { readonly role: string }): string {
  return typeof role === "string" ? role : role.role;
}

function rolesOf(play: Play): string[] {
  return (play.roles ?? []).map(roleName);
}

test("the flag agent_runner_spike_snapshot is false by default", async () => {
  const file = `${ROLE}/defaults/main.yaml`;
  const defaults = mapping(await readYaml(file), file);
  assert.equal(defaults["agent_runner_spike_snapshot"], false);
});

test("the snapshot directory task has owner root, group root and mode 0700", async () => {
  const file = `${ROLE}/tasks/main.yaml`;
  const tasks = listOf<Task>(await readYaml(file), file);
  const snapshot = tasks.find(
    (task) => task["ansible.builtin.file"]?.path === SNAPSHOT_DIR_VARIABLE,
  );
  assert.ok(
    snapshot,
    `${file} needs one task that runs ansible.builtin.file on path "${SNAPSHOT_DIR_VARIABLE}"`,
  );
  const args = snapshot["ansible.builtin.file"];
  assert.equal(args?.state, "directory");
  assert.equal(args?.owner, "root");
  assert.equal(args?.group, "root");
  assert.equal(args?.mode, "0700");
});

test("the snapshot directory task has the guard when: agent_runner_spike_snapshot | bool", async () => {
  const file = `${ROLE}/tasks/main.yaml`;
  const tasks = listOf<Task>(await readYaml(file), file);
  const snapshot = tasks.find(
    (task) => task["ansible.builtin.file"]?.path === SNAPSHOT_DIR_VARIABLE,
  );
  assert.ok(
    snapshot,
    `${file} needs one task that runs ansible.builtin.file on path "${SNAPSHOT_DIR_VARIABLE}"`,
  );
  assert.equal(snapshot.when, "agent_runner_spike_snapshot | bool");
});

function guardOf(task: Task): string {
  const when = typeof task.when === "string" ? task.when : task.when?.[0];
  return when ?? "";
}

test("with every variable at its default, no task creates anything", async () => {
  const defaultsFile = `${ROLE}/defaults/main.yaml`;
  const defaults = mapping(await readYaml(defaultsFile), defaultsFile);
  assert.equal(defaults["agent_runner_spike_snapshot"], false);
  const file = `${ROLE}/tasks/main.yaml`;
  const tasks = listOf<Task>(await readYaml(file), file);
  assert.ok(tasks.length > 0, `${file} needs at least one task`);
  const guards = [
    GUARD,
    K3S_GUARD,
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

test("the role is in the play Converge the agent runner VM and in no other play", async () => {
  const plays = listOf<Play>(await readYaml(PLAY_FILE), PLAY_FILE);
  const target = plays.filter((play) => play.name === PLAY_NAME);
  assert.equal(
    target.length,
    1,
    `${PLAY_FILE} needs exactly one play named "${PLAY_NAME}"`,
  );
  const roles = rolesOf(target[0] as Play);
  assert.equal(
    roles.at(-1),
    ROLE_NAME,
    `add "${ROLE_NAME}" at the end of the roles of the play "${PLAY_NAME}" in ${PLAY_FILE}`,
  );
  for (const play of plays.filter((other) => other.name !== PLAY_NAME)) {
    assert.ok(
      !rolesOf(play).includes(ROLE_NAME),
      `remove "${ROLE_NAME}" from the play "${play.name}" in ${PLAY_FILE}; only "${PLAY_NAME}" runs it`,
    );
  }
});
