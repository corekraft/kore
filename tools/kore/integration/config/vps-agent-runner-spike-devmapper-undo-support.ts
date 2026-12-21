import assert from "node:assert/strict";
import {
  DIR_VAR,
  DROPIN_DEST,
  INSTALL_FLAG,
  MODULES_FILE,
  POOL_VAR,
  REMOVE_FLAG,
  RESTART_HANDLER,
  SCRIPT_PATH,
  SHARED_DROPIN_DIR,
  UNIT_NAME,
  UNIT_PATH,
  assertInOrder,
  assertOnlyReadsBefore,
  commandOf,
  conditionsOf,
  failsWith,
  readInstall,
  readMain,
  readUndo,
  type DevTask,
} from "./vps-agent-runner-spike-devmapper-support.js";

const OWNED = [SCRIPT_PATH, UNIT_PATH, MODULES_FILE, DROPIN_DEST, DIR_VAR];

function startingWith(tasks: readonly DevTask[], start: string): DevTask {
  const found = tasks.find((task) => commandOf(task).startsWith(start));
  assert.ok(found, `devmapper-undo.yaml needs a task that runs ${start}`);
  return found;
}

function assertOn(tasks: readonly DevTask[], register: string): DevTask {
  const found = tasks.find(
    (task) =>
      task["ansible.builtin.assert"] !== undefined &&
      JSON.stringify(task).includes(register),
  );
  assert.ok(found, `devmapper-undo.yaml needs an assert on ${register}`);
  return found;
}

export async function assertTwoFlagsFail(): Promise<void> {
  const main = await readMain();
  const refusal = main.find(
    (task) =>
      task["ansible.builtin.assert"] !== undefined &&
      JSON.stringify(task).includes("devmapper"),
  );
  assert.ok(
    refusal,
    "tasks/main.yaml needs an assert that refuses both flags true",
  );
  assert.deepEqual(conditionsOf(refusal), [`${REMOVE_FLAG} | bool`]);
  assert.ok(
    JSON.stringify(refusal["ansible.builtin.assert"]?.that).includes(
      `not (${INSTALL_FLAG} | bool)`,
    ),
  );
  failsWith(refusal, INSTALL_FLAG, REMOVE_FLAG);
  const undo = main.find(
    (task) => task["ansible.builtin.include_tasks"] === "devmapper-undo.yaml",
  );
  assert.ok(undo);
  assert.ok(
    main.indexOf(refusal) < main.indexOf(undo),
    "the refusal must come before the undo include",
  );
}

export async function assertUndoFailsWhileInUse(): Promise<void> {
  const undo = await readUndo();
  const pods = undo.find(
    (task) =>
      task["ansible.builtin.command"] !== undefined &&
      JSON.stringify(task).includes(
        "agent_runner_spike_devmapper_runtime_classes",
      ),
  );
  assert.ok(
    pods,
    "devmapper-undo.yaml needs a task that reads the pods of the classes in agent_runner_spike_devmapper_runtime_classes",
  );
  assert.equal(pods.check_mode, false);
  assert.ok(
    conditionsOf(pods).some((c) => c.includes("runtime_classes | length > 0")),
    "with the default empty list the pod lookup must not run",
  );
  const podCheck = assertOn(undo, pods.register ?? "no-register");
  failsWith(podCheck, "runtime_classes", "pods");
  const poolRead = startingWith(undo, "dmsetup info");
  assert.ok(commandOf(poolRead).includes(POOL_VAR));
  assert.equal(poolRead.check_mode, false);
  assert.equal(poolRead.changed_when, false);
  const poolCheck = assertOn(undo, poolRead.register ?? "no-register");
  failsWith(poolCheck, POOL_VAR, "in use");
  assertOnlyReadsBefore(undo, poolCheck);
  assertOnlyReadsBefore(undo, podCheck);
}

export async function assertUndoRemovesOnlyWhatTheInstallMade(): Promise<void> {
  const undo = await readUndo();
  const removed = undo
    .filter((task) => task["ansible.builtin.file"]?.state === "absent")
    .map((task) => String(task["ansible.builtin.file"]?.path));
  for (const path of OWNED) {
    assert.ok(
      removed.includes(path),
      `devmapper-undo.yaml must remove ${path}`,
    );
  }
  for (const gone of removed) {
    assert.ok(
      OWNED.includes(gone),
      `devmapper-undo.yaml removes ${gone}, and the install did not make it`,
    );
  }
  const written = (await readInstall()).flatMap((task) => [
    task["ansible.builtin.copy"]?.dest,
    task["ansible.builtin.template"]?.dest,
    task["ansible.builtin.file"]?.state === "directory"
      ? task["ansible.builtin.file"]?.path
      : undefined,
  ]);
  for (const path of written) {
    if (path === undefined || path === SHARED_DROPIN_DIR) {
      continue;
    }
    assert.ok(
      removed.some((gone) => path === gone || path.startsWith(`${gone}/`)),
      `the install writes ${path}, and devmapper-undo.yaml does not remove it, or an enclosing folder of the step`,
    );
  }
}

export async function assertUndoTouchesOnlyItsOwnDevices(): Promise<void> {
  const undo = await readUndo();
  const poolRead = startingWith(undo, "dmsetup info");
  const removePool = startingWith(undo, "dmsetup remove");
  assert.equal(commandOf(removePool).trim(), `dmsetup remove ${POOL_VAR}`);
  assert.ok(
    conditionsOf(removePool).some((c) =>
      c.includes(`${poolRead.register}.rc == 0`),
    ),
    "dmsetup remove must run only when the pool exists, so a retry does not fail",
  );
  const detach = startingWith(undo, "losetup --detach");
  assert.ok(
    JSON.stringify(detach.loop).includes("stdout_lines"),
    "the detach loop must hold only the devices that losetup --associated found for the two files",
  );
  const attached = startingWith(undo, "losetup --associated");
  assert.ok(commandOf(attached).includes(`${DIR_VAR}/{{ item }}`));
  assert.equal(attached.check_mode, false);
  assert.deepEqual(attached.loop, ["data.img", "metadata.img"]);
  assertInOrder(undo, removePool, detach);
}

export async function assertUndoStopsTheUnitAndRestartsBeforeTheRemoval(): Promise<void> {
  const undo = await readUndo();
  const stop = undo.find(
    (task) => task["ansible.builtin.systemd"]?.name === UNIT_NAME,
  );
  assert.ok(stop, "devmapper-undo.yaml needs a task that stops the unit");
  assert.equal(stop["ansible.builtin.systemd"]?.state, "stopped");
  assert.equal(stop["ansible.builtin.systemd"]?.enabled, false);
  assert.ok(
    conditionsOf(stop).length > 2,
    "the stop task must wait for the unit file, so a retry does not fail",
  );
  const flush = undo.find(
    (task) => task["ansible.builtin.meta"] === "flush_handlers",
  );
  assert.ok(
    flush,
    "devmapper-undo.yaml needs flush_handlers, so k3s restarts before the pool is removed",
  );
  const removePool = startingWith(undo, "dmsetup remove");
  assertInOrder(undo, flush, removePool);
  assert.ok(
    undo.some(
      (task) =>
        task["ansible.builtin.file"]?.path === DROPIN_DEST &&
        task.notify === RESTART_HANDLER,
    ),
  );
}
