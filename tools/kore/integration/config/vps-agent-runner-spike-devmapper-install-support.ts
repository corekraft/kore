import assert from "node:assert/strict";
import {
  CHECK_MODE,
  COMMANDS,
  DIR,
  DIR_VAR,
  DROPIN_DEST,
  DROPIN_TEMPLATE,
  FORBIDDEN_NAMES,
  HANDLERS_FILE,
  INSTALL_FLAG,
  INSTALL_GUARD,
  MODULES,
  MODULES_FILE,
  POOL,
  REMOVE_FLAG,
  REMOVE_GUARDS,
  RESTART_HANDLER,
  SCRIPT_PATH,
  SCRIPT_TEMPLATE,
  UNIT_NAME,
  UNIT_PATH,
  UNIT_TEMPLATE,
  assertInOrder,
  assertOnlyReadsBefore,
  commandOf,
  conditionsOf,
  failsWith,
  isReader,
  moduleOf,
  readDefaults,
  readInstall,
  readList,
  readMain,
  readText,
  readUndo,
  renderText,
  taskMentioning,
  type DevTask,
} from "./vps-agent-runner-spike-devmapper-support.js";

function includesOf(tasks: readonly DevTask[], file: string): DevTask[] {
  return tasks.filter((task) => task["ansible.builtin.include_tasks"] === file);
}

export async function assertEveryTaskIsGuarded(): Promise<void> {
  const defaults = await readDefaults();
  assert.equal(defaults[INSTALL_FLAG], false);
  assert.equal(defaults[REMOVE_FLAG], false);
  assert.deepEqual(defaults[`${INSTALL_FLAG}_runtime_classes`], [
    "kata-firecracker",
  ]);
  const main = await readMain();
  const [install] = includesOf(main, "devmapper.yaml");
  const [undo] = includesOf(main, "devmapper-undo.yaml");
  assert.ok(
    install,
    "tasks/main.yaml needs the task that includes devmapper.yaml",
  );
  assert.ok(
    undo,
    "tasks/main.yaml needs the task that includes devmapper-undo.yaml",
  );
  assert.deepEqual(conditionsOf(install), [INSTALL_GUARD]);
  assert.deepEqual(conditionsOf(undo), REMOVE_GUARDS);
  const outside = main.filter(
    (task) =>
      JSON.stringify(task).includes("devmapper") &&
      task !== install &&
      task !== undo &&
      task["ansible.builtin.assert"] === undefined,
  );
  assert.deepEqual(
    outside.map((task) => task.name),
    [],
    "tasks/main.yaml may hold only the include tasks and one assert for the devmapper step; move each other task into devmapper.yaml or devmapper-undo.yaml",
  );
  for (const task of await readInstall()) {
    assert.ok(
      conditionsOf(task).includes(INSTALL_GUARD),
      `task "${task.name}" in devmapper.yaml needs the guard ${INSTALL_GUARD}, so a run with the default false skips it`,
    );
  }
  for (const task of await readUndo()) {
    for (const guard of REMOVE_GUARDS) {
      assert.ok(
        conditionsOf(task).includes(guard),
        `task "${task.name}" in devmapper-undo.yaml needs the guard ${guard}, so a run with the default false skips it`,
      );
    }
  }
}

export async function assertModulesLoadOnlyWhenAbsent(): Promise<void> {
  const tasks = await readInstall();
  const folder = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.path === DIR_VAR &&
      task["ansible.builtin.file"]?.state === "directory",
  );
  assert.ok(
    folder,
    "devmapper.yaml needs one task that creates the folder of the step",
  );
  const modprobes = tasks.filter((task) =>
    commandOf(task).startsWith("modprobe"),
  );
  assert.ok(modprobes.length >= 1);
  for (const task of modprobes) {
    assert.ok(
      task["ansible.builtin.command"]?.creates?.startsWith("/sys/module/"),
      `task "${task.name}" needs creates: /sys/module/<module>, so a second run does not load the module again`,
    );
  }
  const run = taskMentioning(tasks, SCRIPT_PATH, "ansible.builtin.command");
  assert.match(String(run.changed_when), /no change/);
}

export async function assertNoExistingDeviceIsNamed(): Promise<void> {
  const files = [
    await readText(SCRIPT_TEMPLATE),
    await readText(UNIT_TEMPLATE),
    await readText(DROPIN_TEMPLATE),
    JSON.stringify(await readInstall()),
    JSON.stringify(await readUndo()),
  ];
  for (const text of files) {
    for (const pattern of FORBIDDEN_NAMES) {
      assert.ok(
        !pattern.test(text),
        `the devmapper step must not match ${pattern.source}: it creates only its own files, loop devices and pool, and installs nothing`,
      );
    }
  }
  const script = await readText(SCRIPT_TEMPLATE);
  assert.ok(script.includes("{{ agent_runner_spike_devmapper_pool }}"));
  assert.ok(script.includes(DIR_VAR));
}

export async function assertDropinNamesPoolAndFolder(): Promise<void> {
  const rendered = renderText(
    await readText(DROPIN_TEMPLATE),
    await readDefaults(),
  );
  assert.match(
    rendered,
    /^\[plugins\.'io\.containerd\.snapshotter\.v1\.devmapper'\]$/m,
  );
  assert.match(rendered, new RegExp(`^\\s+pool_name = '${POOL}'$`, "m"));
  assert.match(rendered, new RegExp(`^\\s+root_path = '${DIR}/[^']+'$`, "m"));
  assert.match(rendered, /^\s+base_image_size = '2GB'$/m);
  assert.match(rendered, /^\s+async_remove = false$/m);
  const keys = rendered.replaceAll(/pool_name|root_path/g, "");
  assert.ok(
    !/snapshotter\s*=/.test(keys),
    "the drop-in must not set a snapshotter key: the default stays overlayfs",
  );
  assert.equal(
    (rendered.match(/^\[/gm) ?? []).length,
    1,
    "the drop-in holds one table, the devmapper snapshotter, and no CRI table that could change a runtime or a snapshotter",
  );
}

export async function assertDropinIsWrittenAndNotifies(): Promise<void> {
  const install = await readInstall();
  const write = install.find(
    (task) => task["ansible.builtin.template"]?.dest === DROPIN_DEST,
  );
  assert.ok(write, `devmapper.yaml needs the template task for ${DROPIN_DEST}`);
  assert.equal(
    write["ansible.builtin.template"]?.src,
    "devmapper-dropin.toml.j2",
  );
  assert.equal(write.notify, RESTART_HANDLER);
  const handlers = await readList(HANDLERS_FILE);
  assert.ok(
    handlers.some((task) => task.name === RESTART_HANDLER),
    `${HANDLERS_FILE} needs the handler "${RESTART_HANDLER}"`,
  );
  assert.ok(
    !JSON.stringify(install).includes("--snapshotter"),
    "no task may pass --snapshotter to k3s: no pod changes its snapshotter",
  );
}

export async function assertCheckModeOnlyReads(): Promise<void> {
  const tasks = await readInstall();
  const readers = tasks.filter(
    (task) =>
      moduleOf(task) === "ansible.builtin.command" && task.check_mode === false,
  );
  assert.ok(
    readers.length >= 1,
    "devmapper.yaml needs a reader of the commands",
  );
  for (const task of readers) {
    assert.equal(
      task.changed_when,
      false,
      `task "${task.name}" reads only, so it needs changed_when: false`,
    );
  }
  for (const task of tasks.filter((item) => !isReader(item))) {
    assert.notEqual(
      task.check_mode,
      false,
      `task "${task.name}" changes the host, so it must not set check_mode: false`,
    );
  }
}

export async function assertAbsentCommandFailsWithTheFix(): Promise<void> {
  const tasks = await readInstall();
  const lookup = taskMentioning(tasks, "which", "ansible.builtin.command");
  assert.equal(lookup.check_mode, false);
  assert.equal(lookup.failed_when, false);
  for (const command of COMMANDS) {
    assert.ok(
      JSON.stringify(tasks).includes(command),
      `devmapper.yaml must check that ${command} exists`,
    );
  }
  const absent = tasks.find(
    (task) =>
      task["ansible.builtin.assert"] !== undefined &&
      JSON.stringify(task).includes("item.rc"),
  );
  assert.ok(
    absent,
    "devmapper.yaml needs an assert on the result of the command lookup",
  );
  failsWith(absent, "install", "role installs nothing");
  assertOnlyReadsBefore(tasks, absent);
}

export async function assertUnitWaitsInCheckMode(): Promise<void> {
  const tasks = await readInstall();
  const unit = tasks.find(
    (task) => task["ansible.builtin.template"]?.dest === UNIT_PATH,
  );
  assert.ok(unit, `devmapper.yaml needs the template task for ${UNIT_PATH}`);
  assert.ok(
    unit.register,
    "the unit task needs a register key for the check-mode guard",
  );
  const start = tasks.find(
    (task) => task["ansible.builtin.systemd"]?.name === UNIT_NAME,
  );
  assert.ok(start, `devmapper.yaml needs the systemd task for ${UNIT_NAME}`);
  assert.ok(
    conditionsOf(start).includes(
      `not (${CHECK_MODE} and ${unit.register}.changed)`,
    ),
    `task "${start.name}" must wait for the unit file in a check-mode run on a fresh host`,
  );
  assert.equal(start["ansible.builtin.systemd"]?.enabled, true);
  assert.equal(start["ansible.builtin.systemd"]?.state, "started");
  const text = JSON.stringify(tasks);
  assert.ok(MODULES.every((module) => text.includes(module)));
  assert.ok(text.includes(MODULES_FILE));
  assertInOrder(tasks, unit, start);
}
