import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { join } from "node:path";
import { afterEach, test } from "vitest";
import { parse } from "yaml";
import {
  FLAG,
  INSTALL,
  UNDO,
  host,
  removeHosts,
} from "./vps-agent-runner-spike-krun-support.js";

afterEach(removeHosts);

test("a converge with the defaults runs nothing of krun", async () => {
  const run = await (await host()).converge({});
  assert.deepEqual([run.code, run.calls, run.changed], [0, [], "0"]);
});

test("an apply builds in the pinned container on 4 CPUs, installs under one prefix, adds the krun handler and RuntimeClass, and restarts k3s once", async () => {
  const { dir, paths, converge, exists } = await host();
  const run = await converge(INSTALL);
  assert.equal(run.code, 0, run.output);
  assert.equal(run.builds.length, 1);
  assert.match(
    run.builds[0]!,
    /^docker run --rm --name kore-krun-build --cpus 4 .* docker\.io\/library\/rust@sha256:[0-9a-f]{64} bash \/tmp\/krun\/build\.sh$/,
  );
  assert.equal(await exists(join(paths.prefix, "bin/krun")), true);
  assert.equal(await exists(join(paths.prefix, ".kore-version")), true);
  assert.equal(run.restarts, 1);
  assert.equal(
    await fs.readFile(paths.dropin, "utf8"),
    [
      "[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.'krun']",
      "  runtime_type = 'io.containerd.runc.v2'",
      "  privileged_without_host_devices = true",
      "  pod_annotations = ['krun.cpus', 'krun.ram_mib']",
      "  sandboxer = 'podsandbox'",
      "",
      "[plugins.'io.containerd.cri.v1.runtime'.containerd.runtimes.'krun'.options]",
      `  BinaryName = '${paths.prefix}/bin/krun'`,
      "  SystemdCgroup = true",
      "",
    ].join("\n"),
  );
  assert.deepEqual(parse(await fs.readFile(join(dir, "class"), "utf8")), {
    apiVersion: "node.k8s.io/v1",
    kind: "RuntimeClass",
    metadata: { name: "krun" },
    handler: "krun",
    overhead: { podFixed: { cpu: "100m", memory: "200Mi" } },
  });
});

test("a second apply changes nothing and starts no build, and a changed pin builds again", async () => {
  const { dir, sources, converge } = await host();
  await converge(INSTALL);
  const again = await converge(INSTALL);
  assert.deepEqual(
    [again.code, again.changed, again.builds, again.restarts],
    [0, "0", [], 0],
    again.output,
  );
  await fs.writeFile(join(dir, "crun.tar.gz"), "next");
  const sha256 = createHash("sha256").update("next").digest("hex");
  const bumped = [{ ...sources[0]!, sha256 }, ...sources.slice(1)];
  const next = await converge({ ...INSTALL, [`${FLAG}_sources`]: bumped });
  assert.deepEqual([next.code, next.builds.length], [0, 1], next.output);
}, 180_000);

test("check mode on a fresh host builds nothing and writes nothing", async () => {
  const { paths, converge, exists } = await host();
  const run = await converge(INSTALL, { check: true });
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.builds, []);
  for (const path of Object.values(paths)) {
    assert.equal(await exists(path), false, path);
  }
});

test.each([
  [
    "a failed build",
    {},
    { FAKE_BUILD_FAILS: "1" },
    /failed: error: could not compile libkrun\. The installed files and the k3s setup did not change/,
  ],
  [
    "a build that fails with no error output",
    {},
    { FAKE_BUILD_SILENT: "1" },
    /failed: The command exited with a non-zero return code\. The installed files and the k3s setup did not change/,
  ],
  ["an archive with another sha256", { corrupt: true }, {}, /did not match/],
  [
    "a host with no KVM device",
    { [`${FLAG}_kvm_device`]: "/none" },
    {},
    /\/none does not exist.*enable KVM/s,
  ],
])("%s installs nothing and says why", async (_case, extra, env, message) => {
  const { dir, paths, converge, exists } = await host();
  if ("corrupt" in extra) {
    await fs.writeFile(join(dir, "libkrun.tar.gz"), "other");
  }
  const run = await converge({ ...INSTALL, ...extra }, { env });
  assert.notEqual(run.code, 0);
  assert.match(run.output, message);
  assert.equal(await exists(paths.prefix), false);
  assert.equal(await exists(`${paths.prefix}.new`), false);
  assert.equal(await exists(paths.dropin), false);
});

test("the undo refuses while a pod uses krun, then removes what the apply made, and a second undo changes nothing", async () => {
  const { dir, paths, converge, exists } = await host();
  await converge(INSTALL);
  const busy = await converge(UNDO, { env: { FAKE_PODS: "spike/probe" } });
  assert.notEqual(busy.code, 0);
  assert.match(busy.output, /spike\/probe.*kubectl delete pod/s);
  assert.equal(await exists(paths.dropin), true);
  const undone = await converge(UNDO);
  assert.equal(undone.code, 0, undone.output);
  assert.equal(undone.restarts, 1);
  for (const path of [paths.prefix, paths.cache, paths.dropin]) {
    assert.equal(await exists(path), false, path);
  }
  assert.equal(await exists(join(dir, "class")), false);
  assert.equal(await exists(join(dir, "image")), false);
  const again = await converge(UNDO);
  assert.deepEqual(
    [again.code, again.changed, again.restarts],
    [0, "0", 0],
    again.output,
  );
}, 180_000);

test("a rebuild with no libkrun handler keeps the installed krun", async () => {
  const { paths, converge } = await host();
  await converge(INSTALL);
  const marker = join(paths.prefix, ".kore-version");
  const installed = await fs.readFile(marker, "utf8");
  const bumped = { [`${FLAG}_apt_snapshot`]: "20261221T000000Z" };
  const env = { FAKE_NO_LIBKRUN: "1" };
  const run = await converge({ ...INSTALL, ...bumped }, { env });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /does not list \+LIBKRUN\. The installed files/);
  assert.equal(await fs.readFile(marker, "utf8"), installed);
  const binary = await fs.readFile(join(paths.prefix, "bin/krun"), "utf8");
  assert.match(binary, /\+LIBKRUN/);
}, 180_000);

test("a swap that fails says that krun can be absent, and the next run installs it", async () => {
  const { paths, converge, exists } = await host();
  const env = { FAKE_MOVE_FAILS: "1" };
  const failed = await converge(INSTALL, { env });
  assert.notEqual(failed.code, 0);
  assert.match(failed.output, /cannot move\. The krun under .* can be absent/);
  const again = await converge(INSTALL);
  assert.equal(again.code, 0, again.output);
  assert.equal(await exists(join(paths.prefix, "bin/krun")), true);
  assert.equal(await exists(`${paths.prefix}.new`), false);
}, 180_000);

test("an undo that cannot remove the build image says why", async () => {
  const { converge } = await host();
  const env = { FAKE_DOCKER_DOWN: "1" };
  const run = await converge(UNDO, { env });
  assert.notEqual(run.code, 0);
  assert.match(
    run.output,
    /Cannot connect to the Docker daemon\. Start Docker/,
  );
});

test("an apply or an undo that fails late restarts k3s, and the next run ends in the same state as a clean one", async () => {
  const { dir, paths, converge, exists } = await host();
  const made = [
    join(paths.prefix, "bin/krun"),
    paths.dropin,
    join(dir, "class"),
  ];
  const apply = await converge(INSTALL, { env: { FAKE_APPLY_FAILS: "1" } });
  assert.deepEqual([apply.code === 0, apply.restarts], [false, 1]);
  const applied = await converge(INSTALL);
  assert.equal(applied.code, 0, applied.output);
  for (const path of made) {
    assert.equal(await exists(path), true, path);
  }
  const undo = await converge(UNDO, { env: { FAKE_DOCKER_DOWN: "1" } });
  assert.deepEqual([undo.code === 0, undo.restarts], [false, 1]);
  const undone = await converge(UNDO);
  assert.equal(undone.code, 0, undone.output);
  for (const path of [...made, paths.cache, join(dir, "image")]) {
    assert.equal(await exists(path), false, path);
  }
}, 180_000);

test("an undo after k3s is uninstalled runs no k3s command and removes the install", async () => {
  const { dir, paths, converge, exists } = await host();
  await converge(INSTALL);
  await fs.rm(join(dir, "k3s-installed"));
  await fs.rm(paths.dropin);
  const run = await converge(UNDO);
  assert.equal(run.code, 0, run.output);
  const asked = run.calls.filter((call) => call.startsWith("k3s "));
  assert.deepEqual(asked, []);
  assert.equal(await exists(paths.prefix), false);
}, 180_000);

test("the apply and the undo in one run are refused", async () => {
  const run = await (await host()).converge({ ...INSTALL, ...UNDO });
  assert.notEqual(run.code, 0);
  assert.match(run.output, /both true.*Set agent_runner_spike_krun to false/s);
  assert.deepEqual(run.calls, []);
});
