import assert from "node:assert/strict";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  BIN_DIR,
  CHECK_MODE_ONLY,
  GVISOR,
  type Context,
  type Runtime,
  type Step,
  appliesTo,
  argsOf,
  assertOf,
  cmdOf,
  conditionsOf,
  expand,
  interpolate,
  moduleOf,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

export const SIDECAR_VAR = "{{ agent_runner_spike_gvisor_sidecar_dir }}";
export const SENTRY_VAR = "{{ agent_runner_spike_gvisor_sentry }}";
export const SIDECAR_DIR = `${BIN_DIR}/gvisor-bin`;
const SCRATCH_VAR = "{{ agent_runner_spike_gvisor_scratch_dir }}";
const NAME_VAR = "{{ agent_runner_spike_gvisor_sidecar_dir_name }}";

function gvisorSteps(steps: readonly Step[]): Step[] {
  return steps.filter((step) => conditionsOf(step).includes(GVISOR));
}

function mentions(step: Step, text: string): boolean {
  return JSON.stringify(step).includes(text);
}

function copyOf(steps: readonly Step[]): Step | undefined {
  return gvisorSteps(steps).find(
    (step) => argsOf(step)["dest"] === `${SIDECAR_VAR}/`,
  );
}

export function checkSidecarDefaults(defaults: Context): void {
  assert.equal(
    defaults["agent_runner_spike_gvisor_sidecar_dir_name"],
    "gvisor-bin",
  );
  assert.equal(defaults["agent_runner_spike_gvisor_sentry"], "gvisor_sentry");
  assert.equal(interpolate(SIDECAR_VAR, defaults), SIDECAR_DIR);
  assert.equal(
    interpolate(`${SCRATCH_VAR}/${NAME_VAR}`, defaults),
    "/var/cache/kore/gvisor/unpack/gvisor-bin",
  );
}

export function checkSidecarCopy(steps: readonly Step[]): void {
  const copy = copyOf(steps);
  assert.ok(
    copy,
    `the gVisor tasks need one copy task with the dest ${SIDECAR_VAR}/ for the folder of the sidecar files`,
  );
  const args = copy["ansible.builtin.copy"] as Record<string, unknown>;
  assert.equal(args["src"], `${SCRATCH_VAR}/${NAME_VAR}/`);
  assert.equal(args["remote_src"], true);
  assert.equal(
    args["mode"],
    "preserve",
    "the files keep the modes of the archive",
  );
  assert.equal(args["directory_mode"], "0755");
  assert.equal(args["owner"], "root");
  assert.equal(args["group"], "root");
  assert.ok(conditionsOf(copy).includes("spike_fast_unpack | bool"));
  assert.ok(conditionsOf(copy).includes(CHECK_MODE_ONLY));
  const markerAt = steps.findIndex((step) =>
    argsOf(step)["dest"]?.endsWith("/.kore-version"),
  );
  assert.ok(
    steps.indexOf(copy) < markerAt,
    "the marker is written after the folder",
  );
}

export function checkSentryGuard(steps: readonly Step[]): void {
  const gvisor = gvisorSteps(steps);
  const unpack = gvisor.find((step) =>
    cmdOf(step).startsWith("tar --zstd -xf "),
  );
  const stat = gvisor.find(
    (step) =>
      moduleOf(step) === "ansible.builtin.stat" &&
      argsOf(step)["path"] === `${SCRATCH_VAR}/${NAME_VAR}/${SENTRY_VAR}`,
  );
  assert.ok(
    stat,
    "the gVisor tasks need one stat task of the sentry in the scratch folder",
  );
  assert.equal(stat.check_mode, false);
  const check = gvisor.find((step) =>
    String(assertOf(step).that).includes(String(stat.register)),
  );
  assert.ok(
    check,
    "the gVisor tasks need one assert on the stat of the sentry",
  );
  assert.ok(conditionsOf(check).includes(CHECK_MODE_ONLY));
  const message = assertOf(check).fail_msg ?? "";
  assert.match(message, /agent_runner_spike_gvisor_sentry/);
  assert.match(message, /Remove .* run the role again/);
  const copy = copyOf(steps);
  assert.ok(unpack && copy);
  const order = [unpack, stat, check, copy].map((step) => steps.indexOf(step));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
    "the unpack, the stat, the check and the copy run in this order, so a missing sentry stops the role before the copy",
  );
}

export function checkSentryTriggersUnpack(steps: readonly Step[]): void {
  const stat = gvisorSteps(steps).find(
    (step) =>
      moduleOf(step) === "ansible.builtin.stat" &&
      argsOf(step)["path"] === `${SIDECAR_VAR}/${SENTRY_VAR}`,
  );
  assert.ok(
    stat,
    "the gVisor tasks need one stat task of the installed sentry",
  );
  assert.equal(stat.check_mode, false);
  const decide = steps.find((step) => mentions(step, '"spike_fast_unpack":'));
  assert.ok(decide);
  assert.ok(
    mentions(decide, String(stat.register)),
    "a node with the pinned marker and no installed sentry unpacks the release again, so one run repairs the node of the first apply",
  );
}

export function checkNoRestart(steps: readonly Step[]): void {
  const touching = steps.filter(
    (step) =>
      mentions(step, "agent_runner_spike_gvisor_sidecar_dir") ||
      mentions(step, "agent_runner_spike_gvisor_sentry"),
  );
  assert.ok(
    touching.length >= 4,
    "the folder, the sentry stat, the check and the copy are four tasks",
  );
  for (const step of touching) {
    assert.equal(
      step.notify,
      undefined,
      `task "${step.name}" must not notify a handler: the node needs no k3s restart for the folder of the sidecar files`,
    );
  }
}

export function checkOldFolderGoes(steps: readonly Step[]): void {
  const old = steps.find(
    (step) =>
      argsOf(step)["state"] === "absent" &&
      mentions(step, "agent_runner_spike_gvisor_marker"),
  );
  assert.ok(old);
  assert.ok(
    Array.isArray(old.loop) && old.loop.includes(SIDECAR_VAR),
    "a changed marker removes the old folder of the sidecar files, so no file of an old release stays",
  );
}

export async function checkUndoRemovesFolder(
  steps: readonly Step[],
  runtime: Runtime,
): Promise<void> {
  const removal = steps.filter((step) => argsOf(step)["path"] === SIDECAR_VAR);
  assert.equal(
    removal.length,
    1,
    "the undo needs one task for the folder of the sidecar files",
  );
  const [step] = removal as [Step];
  assert.equal(argsOf(step)["state"], "absent");
  assert.ok(appliesTo(step, runtime));
  assert.deepEqual(await expand(step, runtime, "path"), [SIDECAR_DIR]);
  assert.equal(step.notify, undefined);
  assert.equal(
    (await readDefaults())["agent_runner_spike_gvisor_bin_dir"],
    BIN_DIR,
    "the undo removes the folder and keeps the binary folder",
  );
}
