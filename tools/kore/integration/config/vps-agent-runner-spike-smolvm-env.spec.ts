import assert from "node:assert/strict";
import { test } from "vitest";
import {
  RESTART_HANDLER,
  conditionsOf,
  readDefaults,
  renderTemplate,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  BOOT_BINARY_VAR,
  DATA_VAR,
  GUARD,
  PREFIX_VAR,
  REMOVE_CONDITIONS,
  UNIT_DEST,
  UNIT_DIR,
  UNIT_NAME,
  UNIT_TEMPLATE,
  assertNoUnitOrScriptEdits,
  assertOn,
  commandStarting,
  failsWith,
  guardsOnCheckMode,
  inOrder,
  readInstall,
  readUndo,
  reloadsSystemd,
  removesPath,
  statOf,
} from "./vps-agent-runner-spike-smolvm-support.js";

const writeOf = (tasks: readonly Task[]) =>
  tasks.find((task) => task["ansible.builtin.template"]?.src === UNIT_NAME);

test("the k3s unit drop-in sets SMOLVM_DATA_DIR, SMOLVM_AGENT_ROOTFS and SMOLVM_LIB_DIR from the role variables, and the task notifies daemon-reload and the restart handler", async () => {
  const tasks = await readInstall();
  const write = writeOf(tasks);
  assert.ok(write, `needs one template task with the source ${UNIT_NAME}`);
  assert.equal(write["ansible.builtin.template"]?.dest, UNIT_DEST);
  assert.equal(write.notify, RESTART_HANDLER);
  assert.deepEqual(conditionsOf(write), [GUARD]);
  assert.equal(typeof write.register, "string");
  const reload = tasks.find(reloadsSystemd);
  assert.ok(
    reload,
    "needs one ansible.builtin.systemd task with daemon_reload",
  );
  assert.ok(
    conditionsOf(reload).includes(`${write.register}.changed`),
    `task "${reload.name}" must run only when ${write.register} changed, so a rerun reloads nothing`,
  );
  assert.ok(conditionsOf(reload).includes(GUARD));
  const folder = tasks.find(
    (task) => task["ansible.builtin.file"]?.path === UNIT_DIR,
  );
  assert.equal(folder?.["ansible.builtin.file"]?.state, "directory");
  inOrder(tasks, folder!, write, reload);
  const text = await renderTemplate(UNIT_TEMPLATE);
  assert.equal(
    text,
    [
      "[Service]",
      "Environment=SMOLVM_DATA_DIR=/var/lib/smolvm",
      "Environment=SMOLVM_AGENT_ROOTFS=/var/lib/smolvm/agent-rootfs",
      "Environment=SMOLVM_BOOT_BINARY=/var/lib/smolvm/smolvm-vmm",
      "Environment=SMOLVM_LIB_DIR=/var/lib/smolvm/lib",
      "",
    ].join("\n"),
  );
  assert.ok(
    !/PATH=/.test(text),
    "the drop-in must not set PATH: the PATH of k3s holds /usr/local/bin, where the shim is",
  );
  assert.equal(
    (await readDefaults())["agent_runner_spike_smolvm_data_dir"],
    "/var/lib/smolvm",
  );
  assertNoUnitOrScriptEdits(tasks);
});

test("the boot binary is a copy of smolvm-bin named smolvm-vmm in the data folder, made once after the unpack and checked before the drop-in names it", async () => {
  const tasks = await readInstall();
  const copy = commandStarting(
    tasks,
    `install -m 0755 -o root -g root ${PREFIX_VAR}/smolvm-bin ${BOOT_BINARY_VAR}`,
  );
  assert.equal(copy["ansible.builtin.command"]?.creates, BOOT_BINARY_VAR);
  const stat = statOf(tasks, BOOT_BINARY_VAR);
  const fails = assertOn(tasks, `${stat.register}.stat.exists`);
  failsWith(fails, BOOT_BINARY_VAR, "run the role again");
  assert.ok(conditionsOf(fails).includes("not ansible_check_mode"));
  const unpack = commandStarting(tasks, "tar ");
  const dataDir = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.path === DATA_VAR &&
      task["ansible.builtin.file"]?.state === "directory",
  )!;
  inOrder(tasks, unpack, dataDir, copy, stat, fails, writeOf(tasks)!);
  assert.ok(
    !JSON.stringify(tasks).includes("smolvm-bin --") &&
      !tasks.some((task) =>
        /^(\/|\{\{)[^ ]*smolvm(-bin|-vmm)? /.test(
          task["ansible.builtin.command"]?.cmd ?? "",
        ),
      ),
    "the role must copy smolvm-bin and never run it",
  );
});

test("the drop-in tasks skip nothing in a check-mode run, so the run lists the drop-in as changed and no task of the role is new beyond the drop-in and the boot binary copy", async () => {
  const tasks = await readInstall();
  const names = [
    writeOf(tasks)?.name,
    tasks.find(reloadsSystemd)?.name,
    commandStarting(tasks, "install -m 0755").name,
  ];
  for (const task of tasks.filter((item) => names.includes(item.name))) {
    assert.ok(
      !conditionsOf(task).some((c) => c.includes("ansible_check_mode")),
      `task "${task.name}" must not name ansible_check_mode`,
    );
  }
  assert.deepEqual(
    new Set(guardsOnCheckMode(tasks)),
    new Set(["ansible.builtin.get_url", "ansible.builtin.assert"]),
  );
});

test("the undo removes the k3s unit drop-in and reloads systemd", async () => {
  const tasks = await readUndo();
  const remove = removesPath(tasks, UNIT_DEST);
  assert.equal(
    remove.register !== undefined,
    true,
    "the removal needs a register key, so the reload reads whether it changed",
  );
  assert.equal(remove.notify, RESTART_HANDLER);
  for (const condition of REMOVE_CONDITIONS) {
    assert.ok(conditionsOf(remove).includes(condition));
  }
  const reload = tasks.find(reloadsSystemd);
  assert.ok(
    reload,
    "needs one ansible.builtin.systemd task with daemon_reload",
  );
  assert.ok(conditionsOf(reload).includes(`${remove.register}.changed`));
  for (const condition of REMOVE_CONDITIONS) {
    assert.ok(conditionsOf(reload).includes(condition));
  }
  inOrder(tasks, remove, reload);
  assert.equal(
    tasks.filter((task) => task["ansible.builtin.file"]?.path === UNIT_DIR)
      .length,
    0,
    "the undo keeps the folder k3s.service.d, which other drop-ins may use",
  );
});
