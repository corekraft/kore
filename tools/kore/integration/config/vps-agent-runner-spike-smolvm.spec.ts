import assert from "node:assert/strict";
import { parse } from "yaml";
import { test } from "vitest";
import {
  HANDLERS_FILE,
  MAIN_TASKS_FILE,
  RESTART_HANDLER,
  commandOf,
  conditionsOf,
  readDefaults,
  readList,
  readText,
  renderTemplate,
  turnedOffByDefaults,
  type Task,
} from "./vps-agent-runner-spike-kata-support.js";
import {
  CLASS_NAME,
  DATA_VAR,
  DROPIN_DEST,
  DROPIN_TEMPLATE,
  GUARD,
  INSTALL_FLAG,
  LOOKUP,
  MARKER,
  PREFIX_VAR,
  REMOVE_CONDITIONS,
  REMOVE_FLAG,
  RUNTIMECLASS_TEMPLATE,
  SHIM,
  SHIM_VAR,
  SMOLVM_TASKS_NAME,
  TARBALL,
  UNDO_TASKS_NAME,
  assertNoUnitOrScriptEdits,
  assertOn,
  assertPins,
  assertRemovesWhatTheInstallWrote,
  commandStarting,
  failsWith,
  guardsOnCheckMode,
  inOrder,
  onlyReads,
  readInstall,
  readUndo,
  removesPath,
  statOf,
} from "./vps-agent-runner-spike-smolvm-support.js";

const includeOf = (tasks: readonly Task[], file: string) =>
  tasks.filter((task) => task["ansible.builtin.include_tasks"] === file);

test("the install is one included file, and every task in it runs only when agent_runner_spike_smolvm is true, and a run with the defaults runs no smolvm task", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const includes = includeOf(main, SMOLVM_TASKS_NAME);
  assert.equal(
    includes.length,
    1,
    `${MAIN_TASKS_FILE} needs exactly one include of ${SMOLVM_TASKS_NAME}`,
  );
  assert.deepEqual(conditionsOf(includes[0]!), [GUARD]);
  const defaults = await readDefaults();
  assert.equal(defaults[INSTALL_FLAG], false);
  assert.equal(defaults[REMOVE_FLAG], false);
  for (const task of await readInstall()) {
    assert.ok(
      conditionsOf(task).includes(GUARD),
      `task "${task.name}" needs the condition ${GUARD}`,
    );
    assert.ok(
      conditionsOf(task).some((c) => turnedOffByDefaults(c, defaults)),
      `task "${task.name}" can run with the defaults`,
    );
  }
  const loose = main.filter(
    (task) =>
      JSON.stringify(task).includes("smolvm") &&
      !JSON.stringify(task).includes(REMOVE_FLAG) &&
      !JSON.stringify(task).includes(SMOLVM_TASKS_NAME),
  );
  assert.deepEqual(
    loose.map((task) => task.name),
    [],
    "main.yaml holds smolvm only in the includes and the refusal",
  );
  assert.ok(
    !(
      await readText("infra/hosts/vps/roles/agent-runner-spike/tasks/kata.yaml")
    ).includes("smolvm"),
  );
});

test("the read-only checks of the KVM device and the containerd version run in check mode, change nothing and fail with a message that names the fix", async () => {
  const tasks = await readInstall();
  const kvm = statOf(tasks, "/dev/kvm");
  const version = commandStarting(tasks, "k3s kubectl get nodes");
  assert.ok(commandOf(version).includes("containerRuntimeVersion"));
  assert.equal(
    kvm.check_mode,
    false,
    "the stat of /dev/kvm needs check_mode: false",
  );
  assert.equal(
    version.check_mode,
    false,
    "the read of the version needs check_mode: false",
  );
  assert.equal(version.changed_when, false);
  const kvmFails = assertOn(tasks, `${kvm.register}.stat.exists`);
  const versionFails = assertOn(tasks, String(version.register));
  const bounds = JSON.stringify(versionFails["ansible.builtin.assert"]?.that);
  assert.ok(bounds.includes("'2.1', '>='") && bounds.includes("'2.4', '<='"));
  failsWith(kvmFails, "/dev/kvm");
  failsWith(versionFails, "containerd", "2.1", "2.4");
  onlyReads(tasks, versionFails);
  inOrder(tasks, kvm, kvmFails, version, versionFails);
});

test("the archive downloads with the pinned sha256 into the cache folder, and a marker with another value removes the old install before the unpack", async () => {
  const defaults = await readDefaults();
  assertPins(defaults);
  const tasks = await readInstall();
  const download = tasks.find(
    (task) => task["ansible.builtin.get_url"] !== undefined,
  )!;
  assert.deepEqual(download["ansible.builtin.get_url"], {
    url: "{{ agent_runner_spike_smolvm_url }}",
    dest: TARBALL,
    checksum: "sha256:{{ agent_runner_spike_smolvm_sha256 }}",
    owner: "root",
    group: "root",
    mode: "0644",
    timeout: 300,
  });
  const read = commandStarting(tasks, `cat ${MARKER}`);
  assert.deepEqual(
    [read.check_mode, read.changed_when, read.failed_when],
    [false, false, false],
  );
  const unpack = commandStarting(tasks, `tar -xzf ${TARBALL} `);
  assert.ok(
    commandOf(unpack).endsWith(`-C ${PREFIX_VAR} --strip-components=1`),
  );
  assert.equal(
    unpack["ansible.builtin.command"]?.creates,
    `${PREFIX_VAR}/containerd-shim-smolvm-v2`,
  );
  for (const path of [PREFIX_VAR, DATA_VAR, SHIM_VAR]) {
    const remove = removesPath(tasks, path);
    const compares = conditionsOf(remove).some(
      (c) => c.includes("_marker") && c.includes("!="),
    );
    assert.ok(
      compares,
      `the removal of ${path} must compare the marker, so a matching install keeps its files`,
    );
    inOrder(tasks, download, read, remove, unpack);
  }
  const write = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest === MARKER,
  )!;
  assert.equal(
    write["ansible.builtin.copy"]?.content,
    "{{ agent_runner_spike_smolvm_marker }}\n",
  );
  inOrder(tasks, unpack, write);
});

test("the shim and the agent rootfs are checked after the unpack, and the run fails when one is absent", async () => {
  const tasks = await readInstall();
  const unpack = commandStarting(tasks, "tar ");
  const place = [
    commandStarting(tasks, `cp -a ${PREFIX_VAR}/lib ${DATA_VAR}/`),
    commandStarting(tasks, `cp -a ${PREFIX_VAR}/agent-rootfs ${DATA_VAR}/`),
    commandStarting(
      tasks,
      `install -D -m 0755 -o root -g root ${PREFIX_VAR}/containerd-shim-smolvm-v2 ${SHIM_VAR}`,
    ),
  ];
  const marker = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest === MARKER,
  )!;
  inOrder(tasks, unpack, ...place);
  for (const path of [
    SHIM_VAR,
    `${DATA_VAR}/agent-rootfs`,
    `${DATA_VAR}/lib/libkrun.so`,
  ]) {
    const stat = statOf(tasks, path);
    const fails = assertOn(tasks, `${stat.register}.stat.exists`);
    failsWith(fails, path, "run the role again");
    assert.ok(
      conditionsOf(fails).includes("not ansible_check_mode"),
      `task "${fails.name}" needs not ansible_check_mode`,
    );
    inOrder(tasks, place[2]!, stat, fails, marker);
  }
  assert.deepEqual(
    new Set(guardsOnCheckMode(tasks)),
    new Set(["ansible.builtin.get_url", "ansible.builtin.assert"]),
    "only the download and the three asserts may skip in check mode",
  );
});

test("the drop-in names the runtime smolvm with the type io.containerd.smolvm.v2 and the shim path, and it notifies the restart handler", async () => {
  const tasks = await readInstall();
  const write = tasks.find(
    (task) =>
      task["ansible.builtin.template"]?.src ===
      "smolvm-containerd-dropin.toml.j2",
  );
  assert.equal(write?.["ansible.builtin.template"]?.dest, DROPIN_DEST);
  assert.equal(write?.notify, RESTART_HANDLER);
  const handlers = await readList(HANDLERS_FILE);
  assert.ok(handlers.some((handler) => handler.name === RESTART_HANDLER));
  assert.equal(
    await renderTemplate(DROPIN_TEMPLATE),
    [
      "[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.'smolvm']",
      "  runtime_type = 'io.containerd.smolvm.v2'",
      `  runtime_path = '${SHIM}'`,
      "  sandboxer = 'podsandbox'",
      "",
    ].join("\n"),
  );
  assertNoUnitOrScriptEdits(tasks);
});

test("the RuntimeClass smolvm has the handler smolvm and the overhead from the variables, and its diff is read-only and runs in check mode before the apply", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults["agent_runner_spike_smolvm_overhead_cpu"], "250m");
  assert.equal(defaults["agent_runner_spike_smolvm_overhead_memory"], "160Mi");
  const template = await readText(RUNTIMECLASS_TEMPLATE);
  assert.ok(
    template.includes("{{ agent_runner_spike_smolvm_overhead_cpu }}") &&
      template.includes("{{ agent_runner_spike_smolvm_overhead_memory }}"),
  );
  assert.deepEqual(parse(await renderTemplate(RUNTIMECLASS_TEMPLATE)), {
    apiVersion: "node.k8s.io/v1",
    kind: "RuntimeClass",
    metadata: { name: CLASS_NAME },
    handler: CLASS_NAME,
    overhead: { podFixed: { cpu: "250m", memory: "160Mi" } },
  });
  const tasks = await readInstall();
  const diff = commandStarting(tasks, "k3s kubectl diff -f -");
  const apply = commandStarting(tasks, "k3s kubectl apply -f -");
  for (const task of [diff, apply]) {
    assert.equal(
      task["ansible.builtin.command"]?.stdin,
      LOOKUP("smolvm-runtimeclass.yaml.j2"),
    );
  }
  assert.equal(diff.check_mode, false);
  assert.ok(
    String(diff.failed_when).includes("[0, 1]") &&
      String(diff.changed_when).includes("== 1"),
  );
  assert.notEqual(
    apply.check_mode,
    false,
    "the apply must not run in check mode",
  );
  inOrder(tasks, diff, apply);
});

test("the undo fails while a pod uses the RuntimeClass, removes each thing that the install made, and the role refuses to install and remove in one run", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const [include] = includeOf(main, UNDO_TASKS_NAME);
  assert.deepEqual(conditionsOf(include!), REMOVE_CONDITIONS);
  const refusal = assertOn(main, REMOVE_FLAG);
  assert.ok(
    JSON.stringify(refusal["ansible.builtin.assert"]?.that).includes(GUARD),
  );
  assert.deepEqual(conditionsOf(refusal), [`${REMOVE_FLAG} | bool`]);
  failsWith(refusal, REMOVE_FLAG, INSTALL_FLAG);
  inOrder(main, refusal, include!, includeOf(main, SMOLVM_TASKS_NAME)[0]!);
  const tasks = await readUndo();
  const read = commandStarting(tasks, "k3s kubectl get pods -A");
  assert.ok(commandOf(read).includes(`runtimeClassName=="${CLASS_NAME}"`));
  assert.deepEqual([read.check_mode, read.changed_when], [false, false]);
  const guard = assertOn(tasks, String(read.register));
  failsWith(guard, CLASS_NAME, "kubectl delete pod");
  const deletes = tasks.filter(
    (task) =>
      task["ansible.builtin.file"]?.state === "absent" ||
      commandOf(task).includes(" delete "),
  );
  assert.ok(deletes.length >= 5);
  for (const task of deletes) {
    inOrder(tasks, read, guard, task);
    assert.ok(
      REMOVE_CONDITIONS.every((c) => conditionsOf(task).includes(c)),
      `task "${task.name}" needs ${REMOVE_CONDITIONS.join(" and ")}`,
    );
  }
  assert.ok(
    tasks.some(
      (task) =>
        commandOf(task) ===
        `k3s kubectl delete runtimeclass ${CLASS_NAME} --ignore-not-found`,
    ),
  );
  assert.equal(removesPath(tasks, DROPIN_DEST).notify, RESTART_HANDLER);
  await assertRemovesWhatTheInstallWrote(tasks);
});
