import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const TASKS_FILE = `${ROLE}/tasks/main.yaml`;
const SNAPSHOT_GUARD = "agent_runner_spike_snapshot | bool";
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
const REMOVE_FLAG = "agent_runner_spike_access_remove";
const DEFAULTS_FILE = `${ROLE}/defaults/main.yaml`;
const REMOVAL_GUARD = `${REMOVE_FLAG} | bool and not (agent_runner_spike_access | bool)`;
const GUARDS = [
  SNAPSHOT_GUARD,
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
  "agent_runner_spike_lever_reclaim_memory | bool",
  "agent_runner_spike_max_pods | bool",
  "agent_runner_spike_max_pods_remove | bool",
];
const TOKEN_REGISTER = "spike_token";
const KUBECONFIG_TEMPLATE = "spike.kubeconfig.j2";
const KUBECONFIG_DEST = "{{ agent_runner_spike_kubeconfig }}";
const K3S_BINARY = "/usr/local/bin/k3s";
const LINK_PATHS = [
  "/usr/local/bin/kubectl",
  "/usr/local/bin/crictl",
  "/usr/local/bin/ctr",
];
const LINK_PATH_VARIABLE = "{{ item }}";
const LINK_ITEM_VARIABLE = "{{ item.item }}";

interface Task {
  readonly name?: string;
  readonly when?: string | readonly string[];
  readonly no_log?: boolean;
  readonly register?: string;
  readonly loop?: unknown;
  readonly "ansible.builtin.command"?: {
    readonly cmd?: string;
    readonly stdin?: string;
  };
  readonly "ansible.builtin.file"?: {
    readonly path?: string;
    readonly state?: string;
  };
  readonly "ansible.builtin.stat"?: {
    readonly path?: string;
    readonly follow?: boolean;
  };
  readonly "ansible.builtin.template"?: {
    readonly src?: string;
    readonly dest?: string;
    readonly owner?: string;
    readonly group?: string;
    readonly mode?: string;
  };
}

async function readTasks(): Promise<Task[]> {
  const root = await findRoot();
  const value: unknown = parse(await readFile(join(root, TASKS_FILE), "utf8"));
  assert.ok(
    Array.isArray(value),
    `${TASKS_FILE} must hold a YAML list, with one item per line that starts with a dash`,
  );
  return value as Task[];
}

function conditionsOf(task: Task): string[] {
  if (task.when === undefined) {
    return [];
  }
  return typeof task.when === "string" ? [task.when] : [...task.when];
}

function guardOf(task: Task): string | undefined {
  return conditionsOf(task)[0];
}

function isRemoval(task: Task): boolean {
  return guardOf(task)?.startsWith(REMOVAL_GUARD) === true;
}

test("the tasks that use the token have no_log true, and the kubeconfig is owned by agent with mode 0600", async () => {
  const tasks = await readTasks();
  const usesToken = tasks.filter((task) => {
    const text = JSON.stringify(task);
    return text.includes(TOKEN_REGISTER) || text.includes(KUBECONFIG_TEMPLATE);
  });
  assert.ok(
    usesToken.some((task) => task.register === TOKEN_REGISTER),
    `${TASKS_FILE} needs one task that registers ${TOKEN_REGISTER}, the output of k3s kubectl create token`,
  );
  assert.ok(
    usesToken.some(
      (task) => task["ansible.builtin.template"]?.src === KUBECONFIG_TEMPLATE,
    ),
    `${TASKS_FILE} needs one task that writes ${KUBECONFIG_TEMPLATE} with ansible.builtin.template`,
  );
  for (const task of usesToken) {
    assert.equal(
      task.no_log,
      true,
      `task "${task.name}" uses the token and needs no_log: true`,
    );
  }
  const kubeconfig = tasks.find(
    (task) => task["ansible.builtin.template"]?.src === KUBECONFIG_TEMPLATE,
  );
  const args = kubeconfig?.["ansible.builtin.template"];
  assert.equal(args?.dest, KUBECONFIG_DEST);
  assert.equal(args?.owner, "agent");
  assert.equal(args?.group, "agent");
  assert.equal(args?.mode, "0600");
});

test("the kubeconfig write skips in check mode, and keeps the access guard", async () => {
  const tasks = await readTasks();
  const kubeconfig = tasks.find(
    (task) => task["ansible.builtin.template"]?.src === KUBECONFIG_TEMPLATE,
  );
  assert.ok(
    kubeconfig,
    `${TASKS_FILE} needs one task that writes ${KUBECONFIG_TEMPLATE} with ansible.builtin.template`,
  );
  assert.ok(
    conditionsOf(kubeconfig).includes("not ansible_check_mode"),
    `task "${kubeconfig.name}" needs when: not ansible_check_mode, so a check-mode run skips the write before the token and the certificate authority exist`,
  );
  assert.ok(
    conditionsOf(kubeconfig).includes(ACCESS_GUARD),
    `task "${kubeconfig.name}" keeps the guard ${ACCESS_GUARD}`,
  );
});

test("the link removal covers kubectl, crictl and ctr, removes a path only when it is a link to k3s, and has the guard agent_runner_spike_k3s", async () => {
  const tasks = await readTasks();
  const stat = tasks.find(
    (task) => task["ansible.builtin.stat"]?.follow === false,
  );
  assert.ok(
    stat,
    `${TASKS_FILE} needs one task that runs ansible.builtin.stat with follow: false on each link path`,
  );
  assert.equal(stat["ansible.builtin.stat"]?.path, LINK_PATH_VARIABLE);
  assert.deepEqual(stat.loop, LINK_PATHS);
  assert.equal(guardOf(stat), K3S_GUARD);

  const remove = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.state === "absent" &&
      task["ansible.builtin.file"]?.path === LINK_ITEM_VARIABLE,
  );
  assert.ok(
    remove,
    `${TASKS_FILE} needs one task that removes each link path with ansible.builtin.file and state: absent`,
  );
  assert.equal(guardOf(remove), K3S_GUARD);
  const conditions = conditionsOf(remove);
  assert.ok(
    conditions.some((condition) => condition.includes("item.stat.islnk")),
    `the removal of ${LINK_ITEM_VARIABLE} needs the condition item.stat.islnk, the key that ansible.builtin.stat returns for a link, so a file is never removed`,
  );
  assert.ok(
    conditions.some(
      (condition) =>
        condition.includes("item.stat.lnk_target") &&
        condition.includes("'k3s'") &&
        condition.includes("'/usr/local/bin/k3s'"),
    ),
    `the removal of ${LINK_ITEM_VARIABLE} needs the condition that item.stat.lnk_target is k3s or /usr/local/bin/k3s`,
  );
});

test("no condition of the role names the stat key islink, which ansible.builtin.stat never returns", async () => {
  const tasks = await readTasks();
  const conditions = tasks.flatMap(conditionsOf);
  const named = conditions.filter((condition) => condition.includes("islink"));
  assert.deepEqual(
    named,
    [],
    `${TASKS_FILE} must test item.stat.islnk, not item.stat.islink: the stat module returns the key islnk for a link`,
  );
});

test("the removal tasks run only when agent_runner_spike_access_remove is true and the access flag is off, the delete runs only when /usr/local/bin/k3s exists, and every other task has the guard of one variable of the role", async () => {
  const tasks = await readTasks();
  const removals = tasks.filter(isRemoval);

  const absent = removals.find(
    (task) =>
      task["ansible.builtin.file"]?.state === "absent" &&
      task["ansible.builtin.file"]?.path === KUBECONFIG_DEST,
  );
  assert.ok(
    absent,
    `${TASKS_FILE} needs one task that removes ${KUBECONFIG_DEST} with state: absent when the flag is off`,
  );
  assert.equal(guardOf(absent), REMOVAL_GUARD);

  const check = removals.find(
    (task) => task["ansible.builtin.stat"]?.path === K3S_BINARY,
  );
  assert.ok(
    check,
    `${TASKS_FILE} needs one task that runs ansible.builtin.stat on ${K3S_BINARY} when the flag is off`,
  );
  assert.equal(guardOf(check), REMOVAL_GUARD);
  assert.ok(check.register, "the stat of the k3s binary needs a register name");

  const del = removals.find((task) =>
    task["ansible.builtin.command"]?.cmd?.includes("delete"),
  );
  assert.ok(
    del,
    `${TASKS_FILE} needs one task that runs k3s kubectl delete when the flag is off`,
  );
  const cmd = del["ansible.builtin.command"]?.cmd ?? "";
  assert.ok(
    cmd.includes("--ignore-not-found"),
    `the delete in ${TASKS_FILE} needs --ignore-not-found`,
  );
  assert.ok(
    conditionsOf(del).some((condition) =>
      condition.includes(`${check.register}.stat.exists`),
    ),
    `the delete in ${TASKS_FILE} needs the condition ${check.register}.stat.exists, so it runs only when ${K3S_BINARY} exists`,
  );

  for (const task of tasks) {
    if (isRemoval(task)) {
      continue;
    }
    assert.ok(
      GUARDS.includes(guardOf(task) ?? ""),
      `task "${task.name}" needs the guard of one of the role's variables: ${GUARDS.join(", ")}`,
    );
  }
});

async function readDefaults(): Promise<Record<string, unknown>> {
  const root = await findRoot();
  const value: unknown = parse(
    await readFile(join(root, DEFAULTS_FILE), "utf8"),
  );
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${DEFAULTS_FILE} must hold a YAML mapping of role variables`,
  );
  return value as Record<string, unknown>;
}

function turnedOffByDefaults(
  condition: string,
  defaults: Record<string, unknown>,
): boolean {
  return condition.split(" and ").some((atom) => {
    const plain = /^(\w+) \| bool$/.exec(atom.trim());
    if (plain?.[1] !== undefined) {
      return defaults[plain[1]] === false;
    }
    const negated = /^not \((\w+) \| bool\)$/.exec(atom.trim());
    if (negated?.[1] !== undefined) {
      return defaults[negated[1]] === true;
    }
    return false;
  });
}

test("a run with every variable at its default changes nothing", async () => {
  const defaults = await readDefaults();
  assert.equal(
    defaults[REMOVE_FLAG],
    false,
    `${DEFAULTS_FILE} needs ${REMOVE_FLAG}: false, so the removal tasks do nothing by default`,
  );
  const tasks = await readTasks();
  for (const task of tasks) {
    assert.ok(
      conditionsOf(task).some((condition) =>
        turnedOffByDefaults(condition, defaults),
      ),
      `task "${task.name}" can run with the defaults; give it a guard that a variable at its default turns off`,
    );
  }
});
