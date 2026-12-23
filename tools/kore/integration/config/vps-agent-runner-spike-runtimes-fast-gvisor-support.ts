import assert from "node:assert/strict";
import { covers } from "./vps-agent-runner-spike-kata-undo-support.js";
import { PREFIX } from "./vps-agent-runner-spike-kata-support.js";
import {
  BIN_DIR,
  CACHE_DIR,
  CHECK_MODE_ONLY,
  DROPIN_DIR,
  GVISOR,
  GVISOR_SHA512,
  KATA_CACHE_DIR,
  TOML_TEMPLATE,
  type Context,
  type Runtime,
  type Step,
  appliesTo,
  argsOf,
  assertOf,
  cmdOf,
  conditionsOf,
  contextOf,
  expand,
  interpolate,
  moduleOf,
  render,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

const CACHE_VAR = "{{ agent_runner_spike_gvisor_cache_dir }}";
const BIN_VAR = "{{ agent_runner_spike_gvisor_bin_dir }}";

export function checkGvisorDefaults(defaults: Context): void {
  assert.equal(defaults["agent_runner_spike_gvisor_release"], "20261214.0");
  assert.equal(
    interpolate(String(defaults["agent_runner_spike_gvisor_url"]), defaults),
    "https://storage.googleapis.com/gvisor/releases/release/20261214.0/x86_64/gvisor.tar.zstd",
  );
  assert.equal(defaults["agent_runner_spike_gvisor_sha512"], GVISOR_SHA512);
  assert.equal(defaults["agent_runner_spike_gvisor_cache_dir"], CACHE_DIR);
  assert.equal(defaults["agent_runner_spike_gvisor_bin_dir"], BIN_DIR);
  assert.deepEqual(defaults["agent_runner_spike_gvisor_binaries"], [
    "runsc",
    "containerd-shim-runsc-v1",
  ]);
  const scratch = interpolate(
    "{{ agent_runner_spike_gvisor_scratch_dir }}",
    defaults,
  );
  assert.ok(
    scratch.startsWith(`${CACHE_DIR}/`),
    "the scratch folder lives in the cache folder, so the undo removes it with the cache folder",
  );
}

export function checkGvisorDownload(steps: readonly Step[]): void {
  const gvisor = steps.filter((step) => conditionsOf(step).includes(GVISOR));
  const download = gvisor.find(
    (step) => moduleOf(step) === "ansible.builtin.get_url",
  );
  assert.ok(download, "the gVisor tasks need one get_url task");
  const args = argsOf(download);
  assert.equal(args["url"], "{{ agent_runner_spike_gvisor_url }}");
  assert.equal(
    args["checksum"],
    "sha512:{{ agent_runner_spike_gvisor_sha512 }}",
  );
  assert.ok(args["dest"]?.startsWith(`${CACHE_VAR}/`));
  for (const step of steps.filter(
    (item) => moduleOf(item) === "ansible.builtin.command",
  )) {
    assert.doesNotMatch(
      cmdOf(step),
      /runsc|\{\{ agent_runner_spike_gvisor_bin_dir/,
      `task "${step.name}" must not run a binary of the archive`,
    );
  }
}

export function checkGvisorOrder(steps: readonly Step[]): void {
  const gvisor = steps.filter((step) => conditionsOf(step).includes(GVISOR));
  const unpack = gvisor.find((step) =>
    cmdOf(step).startsWith("tar --zstd -xf "),
  );
  const find = gvisor.find((step) => moduleOf(step) === "ansible.builtin.find");
  const check = gvisor.find((step) =>
    String(assertOf(step).that).includes("agent_runner_spike_gvisor_binaries"),
  );
  const copy = gvisor.find(
    (step) => argsOf(step)["dest"] === `${BIN_VAR}/{{ item.path | basename }}`,
  );
  const marker = gvisor.find(
    (step) => argsOf(step)["dest"] === `${CACHE_VAR}/.kore-version`,
  );
  const old = gvisor.find((step) => argsOf(step)["state"] === "absent");
  assert.ok(unpack && find && check && copy && marker && old);
  assert.ok(
    cmdOf(unpack).endsWith("-C {{ agent_runner_spike_gvisor_scratch_dir }}"),
  );
  assert.ok(
    conditionsOf(check).includes(CHECK_MODE_ONLY),
    "a check-mode run skips the unpack, so the check of the files waits for a real run",
  );
  assert.match(assertOf(check).fail_msg ?? "", /Remove .* run the role again/);
  assert.match(String(old.when), /agent_runner_spike_gvisor_marker/);
  const order = [old, unpack, find, check, copy, marker].map((step) =>
    steps.indexOf(step),
  );
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "the old files go first, then the unpack, the file list, the check, the copy and the marker",
  );
}

export async function checkGvisorToml(
  steps: readonly Step[],
  runsc: Runtime,
): Promise<void> {
  const expected = {
    runsc: ["/etc/containerd/runsc.toml", "systrap"],
    "runsc-kvm": ["/etc/containerd/runsc-kvm.toml", "kvm"],
  };
  for (const item of runsc.classes) {
    const [file, platform] = expected[item.handler as keyof typeof expected];
    assert.equal(item.config, file);
    assert.equal(
      await render(TOML_TEMPLATE, await contextOf(runsc, item)),
      `[runsc_config]\n  platform = "${platform}"\n`,
    );
  }
  const toml = steps.find((step) => argsOf(step)["src"] === TOML_TEMPLATE);
  assert.ok(toml, "the install file needs one template task for runsc.toml.j2");
  assert.deepEqual(await expand(toml, runsc, "dest"), [
    "/etc/containerd/runsc.toml",
    "/etc/containerd/runsc-kvm.toml",
  ]);
}

export function checkUndoOrder(steps: readonly Step[]): void {
  const pods = steps.find((step) => cmdOf(step).includes("get pods"));
  const check = steps.find((step) =>
    String(assertOf(step).that).includes("stdout"),
  );
  const del = steps.find((step) =>
    cmdOf(step).startsWith("k3s kubectl delete runtimeclass "),
  );
  const dropins = steps.find((step) =>
    String(argsOf(step)["path"]).includes("item.dropin"),
  );
  assert.ok(pods && check && del && dropins);
  assert.equal(pods.check_mode, false);
  assert.equal(pods.changed_when, false);
  assert.match(cmdOf(pods), /runtimeClassName=="\{\{ item\.handler \}\}"/);
  assert.match(assertOf(check).fail_msg ?? "", /Delete .* run the role again/);
  const order = [pods, check, del, dropins].map((step) => steps.indexOf(step));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "the pods are read and checked before anything is deleted",
  );
  assert.ok(
    conditionsOf(del).some((condition) => condition.includes("stat.exists")),
    "the cluster steps run only when the k3s binary exists",
  );
}

export async function checkUndoPaths(
  steps: readonly Step[],
  runtime: Runtime,
): Promise<void> {
  const removed: string[] = [];
  for (const step of steps.filter(
    (item) => appliesTo(item, runtime) && argsOf(item)["state"] === "absent",
  )) {
    removed.push(...(await expand(step, runtime, "path")));
  }
  const written = runtime.classes.map((item) => `${DROPIN_DIR}/${item.dropin}`);
  if (runtime.kind === "gvisor") {
    written.push(
      ...runtime.classes.map((item) => item.config),
      `${BIN_DIR}/runsc`,
      `${BIN_DIR}/containerd-shim-runsc-v1`,
      `${BIN_DIR}/gvisor-bin`,
      CACHE_DIR,
    );
  }
  assert.deepEqual(
    [...removed].sort(),
    [...written].sort(),
    `the undo of ${runtime.flag} must remove what its install made and nothing else`,
  );
  for (const path of [
    PREFIX,
    KATA_CACHE_DIR,
    DROPIN_DIR,
    BIN_DIR,
    "/etc/containerd",
  ]) {
    assert.ok(
      !removed.some((item) => covers(item, path)),
      `the undo of ${runtime.flag} must keep ${path}`,
    );
  }
}
