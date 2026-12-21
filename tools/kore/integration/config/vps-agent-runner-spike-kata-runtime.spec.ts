import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import { parse } from "yaml";
import {
  KATA_TASKS_FILE,
  HANDLERS_FILE,
  DROPIN_TEMPLATE,
  RUNTIMECLASS_TEMPLATE,
  VERSION,
  SHA256,
  URL,
  PREFIX,
  HANDLER_NAME,
  SHIM,
  QEMU_TOML,
  DROPIN_DEST,
  RESTART_HANDLER,
  readList,
  readDefaults,
  commandOf,
  indexOfTask,
  renderTemplate,
  roleFiles,
} from "./vps-agent-runner-spike-kata-support.js";

test("the defaults pin Kata Containers 4.5.0 by version, URL and sha256, and the flag is off", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults["agent_runner_spike_kata"], false);
  assert.equal(defaults["agent_runner_spike_kata_version"], VERSION);
  assert.equal(defaults["agent_runner_spike_kata_url"], URL);
  assert.equal(defaults["agent_runner_spike_kata_sha256"], SHA256);
  assert.equal(defaults["agent_runner_spike_kata_prefix"], PREFIX);
  assert.equal(
    defaults["agent_runner_spike_kata_cache_dir"],
    "/var/cache/kore/kata",
  );
  assert.equal(defaults["agent_runner_spike_kata_overhead_memory"], "200Mi");
  assert.equal(defaults["agent_runner_spike_kata_overhead_cpu"], "100m");
});

test("no file of the role says latest, and none names kata-deploy", async () => {
  const root = await findRoot();
  for (const file of await roleFiles()) {
    const text = await readFile(file, "utf8");
    const name = file.slice(root.length + 1);
    assert.ok(
      !/\blatest\b/i.test(text),
      `${name} says latest; pin an exact version and its sha256`,
    );
    assert.ok(
      !/kata-deploy/i.test(text),
      `${name} names kata-deploy; the role installs the static tarball and writes the drop-in itself`,
    );
  }
});

test("the drop-in renders the runtime of brief and lists only the two size annotations", async () => {
  const rendered = await renderTemplate(DROPIN_TEMPLATE);
  assert.equal(
    rendered,
    `[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.'${HANDLER_NAME}']
  runtime_type = 'io.containerd.${HANDLER_NAME}.v2'
  runtime_path = '${SHIM}'
  privileged_without_host_devices = true
  pod_annotations = ['io.katacontainers.config.hypervisor.default_vcpus', 'io.katacontainers.config.hypervisor.default_memory']
  container_annotations = ['io.kubernetes.container.terminationMessage*']

[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.'${HANDLER_NAME}'.options]
  ConfigPath = '${QEMU_TOML}'
`,
  );
  const annotations = /pod_annotations = \[(.*)\]/.exec(rendered)?.[1] ?? "";
  assert.deepEqual(annotations.split(", "), [
    "'io.katacontainers.config.hypervisor.default_vcpus'",
    "'io.katacontainers.config.hypervisor.default_memory'",
  ]);
  assert.ok(rendered.includes("privileged_without_host_devices = true"));
});

test("the drop-in goes into the config-v3.toml.d folder of k3s, and a change restarts k3s", async () => {
  const tasks = await readList(KATA_TASKS_FILE);
  const dropin = tasks.find(
    (task) =>
      task["ansible.builtin.template"]?.src ===
      "kata-containerd-dropin.toml.j2",
  );
  assert.equal(dropin?.["ansible.builtin.template"]?.dest, DROPIN_DEST);
  assert.equal(dropin?.notify, RESTART_HANDLER);
  const folder = tasks.find(
    (task) =>
      task["ansible.builtin.file"]?.path ===
      "/var/lib/rancher/k3s/agent/etc/containerd/config-v3.toml.d",
  );
  assert.equal(folder?.["ansible.builtin.file"]?.state, "directory");
  assert.ok(
    dropin && folder && indexOfTask(tasks, folder) < indexOfTask(tasks, dropin),
  );
});

test("the RuntimeClass has the same name and handler, the overhead from the defaults and no scheduling", async () => {
  const rendered = parse(
    await renderTemplate(RUNTIMECLASS_TEMPLATE),
  ) as unknown;
  assert.deepEqual(rendered, {
    apiVersion: "node.k8s.io/v1",
    kind: "RuntimeClass",
    metadata: { name: HANDLER_NAME },
    handler: HANDLER_NAME,
    overhead: { podFixed: { memory: "200Mi", cpu: "100m" } },
  });
});

test("the handler restarts k3s and waits for the readyz of its API, in that order", async () => {
  const handlers = await readList(HANDLERS_FILE);
  const restart = handlers.find((handler) => handler.name === RESTART_HANDLER);
  assert.deepEqual(restart?.["ansible.builtin.service"], {
    name: "k3s",
    state: "restarted",
  });
  const wait = handlers.find(
    (handler) => commandOf(handler) === "k3s kubectl get --raw /readyz",
  );
  assert.ok(
    wait,
    `${HANDLERS_FILE} needs one handler that runs k3s kubectl get --raw /readyz`,
  );
  assert.equal(wait.listen, RESTART_HANDLER);
  assert.equal(wait.changed_when, false);
  assert.ok(
    restart && indexOfTask(handlers, restart) < indexOfTask(handlers, wait),
  );
});

test("the only service the role restarts or stops is k3s, and no command touches docker, containerd of Docker or nftables", async () => {
  const everything = [
    ...(await readList(KATA_TASKS_FILE)),
    ...(await readList(HANDLERS_FILE)),
  ];
  for (const task of everything) {
    const service = task["ansible.builtin.service"];
    if (service !== undefined) {
      assert.equal(
        service.name,
        "k3s",
        `task "${task.name}" acts on the service ${service.name}; the Kata install may touch only k3s`,
      );
    }
    assert.ok(
      !/\b(systemctl|service|docker|nftables|nft|iptables)\b/.test(
        commandOf(task),
      ),
      `task "${task.name}" runs a command that can touch a service other than k3s`,
    );
  }
  const text = JSON.stringify(everything);
  for (const other of ["docker", "nftables", "systemd"]) {
    assert.ok(
      !text.includes(other),
      `the Kata install names ${other}; it may restart k3s only`,
    );
  }
});
