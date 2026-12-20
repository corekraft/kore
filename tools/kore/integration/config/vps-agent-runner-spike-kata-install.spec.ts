import assert from "node:assert/strict";
import { test } from "vitest";
import {
  MAIN_TASKS_FILE,
  KATA_TASKS_NAME,
  KATA_TASKS_FILE,
  KATA_GUARD,
  PREFIX,
  SHIM,
  QEMU_TOML,
  MODULES_FILE,
  MODULES,
  MARKER,
  TARBALL,
  UNPACK,
  MIN_FREE_BYTES,
  readList,
  readDefaults,
  conditionsOf,
  commandOf,
  findTask,
  indexOfTask,
  turnedOffByDefaults,
} from "./vps-agent-runner-spike-kata-support.js";

test("the install is one included file, and every task in it runs only when agent_runner_spike_kata is true", async () => {
  const main = await readList(MAIN_TASKS_FILE);
  const include = main.find(
    (task) => task["ansible.builtin.include_tasks"] === KATA_TASKS_NAME,
  );
  assert.ok(
    include,
    `${MAIN_TASKS_FILE} needs one task that runs ansible.builtin.include_tasks on ${KATA_TASKS_NAME}`,
  );
  assert.deepEqual(conditionsOf(include), [KATA_GUARD]);
  const tasks = await readList(KATA_TASKS_FILE);
  assert.ok(tasks.length > 0, `${KATA_TASKS_FILE} holds no task`);
  for (const task of tasks) {
    assert.ok(
      conditionsOf(task).includes(KATA_GUARD),
      `task "${task.name}" needs the condition ${KATA_GUARD}, so a run with the defaults skips it`,
    );
  }
});

test("a run with every variable at its default runs no Kata task", async () => {
  const defaults = await readDefaults();
  const main = await readList(MAIN_TASKS_FILE);
  const tasks = [
    ...main.filter(
      (task) => task["ansible.builtin.include_tasks"] === KATA_TASKS_NAME,
    ),
    ...(await readList(KATA_TASKS_FILE)),
  ];
  for (const task of tasks) {
    assert.ok(
      conditionsOf(task).some((condition) =>
        turnedOffByDefaults(condition, defaults),
      ),
      `task "${task.name}" can run with the defaults; give it the condition ${KATA_GUARD}`,
    );
  }
});

test("the read-only checks run in check mode, change nothing and fail with a message that names the fix", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const probes = [
    "/dev/kvm",
    "/dev/net/tun",
    "vmx|svm",
    "kvm_amd/parameters/nested",
    "kvm_intel/parameters/nested",
    "/opt",
  ];
  for (const probe of probes) {
    const task = findTask(tasks, probe);
    assert.equal(
      task.check_mode,
      false,
      `task "${task.name}" reads ${probe}; it needs check_mode: false so a check-mode run still reads it`,
    );
    if (task["ansible.builtin.command"] !== undefined) {
      assert.equal(
        task.changed_when,
        false,
        `task "${task.name}" only reads; it needs changed_when: false`,
      );
    }
  }
  const asserts = tasks.filter(
    (task) => task["ansible.builtin.assert"] !== undefined,
  );
  assert.ok(asserts.length >= probes.length - 1);
  for (const task of asserts) {
    const message = task["ansible.builtin.assert"]?.fail_msg ?? "";
    assert.ok(
      message.length > 40,
      `task "${task.name}" needs a fail_msg that says what is missing and what to do`,
    );
  }
  const disk = findTask(tasks, "/opt");
  assert.ok(
    JSON.stringify(tasks).includes(String(MIN_FREE_BYTES)),
    `${KATA_TASKS_FILE} needs the minimum of 6 GiB, ${MIN_FREE_BYTES} bytes, free on /opt; see task "${disk.name}"`,
  );
});

test("the package zstd comes from apt", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const apt = tasks.find((task) => task["ansible.builtin.apt"] !== undefined);
  assert.equal(apt?.["ansible.builtin.apt"]?.name, "zstd");
  assert.equal(apt?.["ansible.builtin.apt"]?.state, "present");
});

test("the modules vhost_vsock, vhost_net and tun load at boot and now", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const boot = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest === MODULES_FILE,
  );
  assert.equal(
    boot?.["ansible.builtin.copy"]?.content,
    `${MODULES.join("\n")}\n`,
  );
  const load = tasks.find((task) => commandOf(task) === "modprobe {{ item }}");
  assert.ok(
    load,
    `${KATA_TASKS_FILE} needs one command task that runs modprobe {{ item }}; the pinned ansible-core has no modprobe module`,
  );
  assert.deepEqual(load.loop, MODULES);
  assert.equal(
    load["ansible.builtin.command"]?.creates,
    "/sys/module/{{ item }}",
    "creates keeps the task idempotent: a loaded module has a folder in /sys/module",
  );
});

test("the tarball downloads with the pinned sha256 into the cache folder", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const download = tasks.find(
    (task) => task["ansible.builtin.get_url"] !== undefined,
  );
  assert.equal(
    download?.["ansible.builtin.get_url"]?.url,
    "{{ agent_runner_spike_kata_url }}",
  );
  assert.equal(download?.["ansible.builtin.get_url"]?.dest, TARBALL);
  assert.equal(
    download?.["ansible.builtin.get_url"]?.checksum,
    "sha256:{{ agent_runner_spike_kata_sha256 }}",
  );
});

test("a marker with another version removes the old prefix before the unpack, and the marker is written after the unpack", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const read = tasks.find((task) => commandOf(task).includes(MARKER));
  assert.equal(
    read?.check_mode,
    false,
    "the read of the marker needs check_mode: false",
  );
  assert.equal(read?.changed_when, false);
  const remove = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.state === "absent" &&
      task["ansible.builtin.file"]?.path ===
        "{{ agent_runner_spike_kata_prefix }}",
  );
  assert.ok(
    remove,
    `${KATA_TASKS_FILE} needs one task that removes the prefix with state: absent`,
  );
  assert.ok(
    conditionsOf(remove).some((condition) =>
      condition.includes("agent_runner_spike_kata_marker"),
    ),
    "the removal of the old prefix needs a condition on the marker, so a matching install keeps its files",
  );
  const unpack = tasks.find((task) => commandOf(task) === UNPACK);
  assert.ok(
    unpack,
    `${KATA_TASKS_FILE} needs one command task that runs ${UNPACK}`,
  );
  const marker = tasks.find(
    (task) => task["ansible.builtin.copy"]?.dest === MARKER,
  );
  assert.equal(
    marker?.["ansible.builtin.copy"]?.content,
    "{{ agent_runner_spike_kata_marker }}\n",
  );
  assert.ok(read && marker);
  assert.ok(indexOfTask(tasks, read) < indexOfTask(tasks, remove));
  assert.ok(indexOfTask(tasks, remove) < indexOfTask(tasks, unpack));
  assert.ok(indexOfTask(tasks, unpack) < indexOfTask(tasks, marker));
  const defaults = await readDefaults();
  assert.equal(
    defaults["agent_runner_spike_kata_marker"],
    "{{ agent_runner_spike_kata_version }} {{ agent_runner_spike_kata_sha256 }}",
  );
});

test("the shim and the qemu runtime-rs toml are checked after the unpack, and the run fails when one is absent", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const unpack = tasks.find((task) => commandOf(task) === UNPACK);
  assert.ok(unpack);
  for (const path of [SHIM, QEMU_TOML]) {
    const pattern = path.replace(
      PREFIX,
      "{{ agent_runner_spike_kata_prefix }}",
    );
    const stat = tasks.find((task) =>
      JSON.stringify(task["ansible.builtin.stat"] ?? {}).includes(pattern),
    );
    assert.ok(stat, `${KATA_TASKS_FILE} needs one stat task for ${pattern}`);
    assert.ok(indexOfTask(tasks, unpack) < indexOfTask(tasks, stat));
    const fails = tasks.find((task) =>
      JSON.stringify(task["ansible.builtin.assert"] ?? {}).includes(
        `${stat.register}.stat.exists`,
      ),
    );
    assert.ok(
      fails,
      `${KATA_TASKS_FILE} needs an assert on ${stat.register}.stat.exists that fails when ${pattern} is absent`,
    );
    assert.ok(
      conditionsOf(fails).includes("not ansible_check_mode"),
      `task "${fails.name}" needs when: not ansible_check_mode, because a check-mode run skips the unpack and the files are then absent`,
    );
  }
});

test("the RuntimeClass diff is read-only and runs in check mode, and the apply follows it", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const lookup =
    "{{ lookup('ansible.builtin.template', 'kata-runtimeclass.yaml.j2') }}";
  const diff = tasks.find(
    (task) => commandOf(task) === "k3s kubectl diff -f -",
  );
  assert.ok(
    diff,
    `${KATA_TASKS_FILE} needs one command task that runs k3s kubectl diff -f -`,
  );
  assert.equal(diff["ansible.builtin.command"]?.stdin, lookup);
  assert.equal(diff.check_mode, false);
  assert.ok(
    String(diff.failed_when).includes("[0, 1]"),
    "rc 1 of kubectl diff means a diff, so only a code outside 0 and 1 fails",
  );
  assert.ok(String(diff.changed_when).includes("== 1"));
  const apply = tasks.find(
    (task) => commandOf(task) === "k3s kubectl apply -f -",
  );
  assert.ok(
    apply,
    `${KATA_TASKS_FILE} needs one command task that runs k3s kubectl apply -f -`,
  );
  assert.equal(apply["ansible.builtin.command"]?.stdin, lookup);
  assert.ok(indexOfTask(tasks, diff) < indexOfTask(tasks, apply));
});
