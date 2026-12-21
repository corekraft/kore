import assert from "node:assert/strict";
import {
  CACHE_DIR,
  CONFIG_COPY,
  DROPIN,
  FLAG,
  HANDLER,
  KATA_PREFIX,
  MAIN_TASKS_FILE,
  PREFIX,
  REMOVE_FLAG,
  RESTART_HANDLER,
  UNDO_FILE,
  argOf,
  argsOf,
  assertInOrder,
  assertOnRegister,
  assertOnlyReadsBefore,
  assertReads,
  commandOf,
  conditionsOf,
  failsWith,
  flatDefaults,
  includeOf,
  readDefaults,
  readSteps,
  refusalOf,
  render,
  taskMentioning,
  type Defaults,
  type DevTask,
} from "./vps-agent-runner-spike-firecracker-support.js";

const FORBIDDEN = [
  "dmsetup",
  "losetup",
  "devmapper",
  `${KATA_PREFIX}"`,
  'agent_runner_spike_kata_prefix }}"',
  'agent_runner_spike_kata_config_dir }}"',
];

async function assertTwoFlagsFail(): Promise<void> {
  const main = await readSteps(MAIN_TASKS_FILE);
  const refusal = refusalOf(main);
  assert.deepEqual(conditionsOf(refusal), [`${REMOVE_FLAG} | bool`]);
  assert.ok(
    JSON.stringify(refusal["ansible.builtin.assert"]?.that).includes(
      `not (${FLAG} | bool)`,
    ),
  );
  failsWith(refusal, FLAG, REMOVE_FLAG);
  assert.ok(
    main.indexOf(refusal) <
      main.indexOf(includeOf(main, "firecracker-undo.yaml")),
    "the refusal must come before the undo include",
  );
}

function removedPaths(undo: readonly DevTask[], defaults: Defaults): string[] {
  return undo
    .filter((task) => argsOf(task)["state"] === "absent")
    .map((task) => render(argOf(task, "path"), defaults));
}

function assertUndoTouchesOnlyItsOwn(
  undo: readonly DevTask[],
  removed: readonly string[],
): void {
  const text = JSON.stringify(undo);
  for (const forbidden of FORBIDDEN) {
    assert.ok(
      !text.includes(forbidden),
      `the undo must never touch ${forbidden}`,
    );
  }
  for (const path of removed) {
    assert.ok(
      path !== KATA_PREFIX && path !== `${KATA_PREFIX}/share/kore/runtime-rs`,
    );
  }
}

export async function assertUndoFailsWhileAPodUsesTheClass(): Promise<void> {
  const defaults = await flatDefaults();
  assert.deepEqual(
    (await readDefaults())["agent_runner_spike_devmapper_runtime_classes"],
    [HANDLER],
    "the pool undo must refuse while a pod uses the Firecracker class",
  );
  await assertTwoFlagsFail();
  const undo = await readSteps(UNDO_FILE);
  const pods = taskMentioning(undo, "get pods -A", "ansible.builtin.command");
  assert.ok(
    JSON.stringify(pods).includes("agent_runner_spike_firecracker_handler"),
  );
  assertReads(pods);
  const podCheck = assertOnRegister(undo, pods);
  failsWith(podCheck, "agent_runner_spike_firecracker_handler", "pods");
  assertOnlyReadsBefore(undo, podCheck);
  const removed = removedPaths(undo, defaults);
  assert.deepEqual(
    [...removed].sort(),
    [CACHE_DIR, CONFIG_COPY, DROPIN, PREFIX].sort(),
  );
  const deleteClass = taskMentioning(
    undo,
    "delete runtimeclass",
    "ansible.builtin.command",
  );
  assert.equal(
    render(commandOf(deleteClass), defaults),
    `k3s kubectl delete runtimeclass ${HANDLER} --ignore-not-found`,
  );
  const dropinRemoval = undo.find(
    (task) =>
      argsOf(task)["state"] === "absent" &&
      render(argOf(task, "path"), defaults) === DROPIN,
  );
  assert.ok(dropinRemoval);
  assert.equal(dropinRemoval.notify, RESTART_HANDLER);
  assertInOrder(undo, podCheck, deleteClass, dropinRemoval);
  assertUndoTouchesOnlyItsOwn(undo, removed);
}
