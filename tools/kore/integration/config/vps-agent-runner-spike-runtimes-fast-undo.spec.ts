import assert from "node:assert/strict";
import { test } from "vitest";
import { readDefaults } from "./vps-agent-runner-spike-kata-support.js";
import {
  checkUndoOrder,
  checkUndoPaths,
} from "./vps-agent-runner-spike-runtimes-fast-gvisor-support.js";
import {
  NAMES,
  MAIN_FILE,
  INSTALL_NAME,
  UNDO_NAME,
  UNDO_FILE,
  RESTART_HANDLER,
  type Runtime,
  type Step,
  argsOf,
  assertOf,
  classesOf,
  interpolate,
  readRuntimes,
  readSteps,
} from "./vps-agent-runner-spike-runtimes-fast-support.js";

test("each undo fails while a pod uses its RuntimeClass, removes only what its install made, and never removes /opt/kata", async () => {
  const defaults = await readDefaults();
  const steps = await readSteps(UNDO_FILE);
  checkUndoOrder(steps);
  const dropins = steps.find((step) =>
    String(argsOf(step)["path"]).includes("item.dropin"),
  );
  assert.equal(dropins?.notify, RESTART_HANDLER);
  for (const runtime of await classesOf()) {
    await checkUndoPaths(steps, runtime);
  }
  const text = JSON.stringify(steps);
  assert.equal(
    text.includes(String(defaults["agent_runner_spike_kata_prefix"])),
    false,
  );
  assert.doesNotMatch(text, /agent_runner_spike_kata_(prefix|cache_dir)/);
});

test("an install flag and its remove flag together fail with a message that names the fix", async () => {
  const main = await readSteps(MAIN_FILE);
  const first = (await readSteps(UNDO_FILE))[0] as Step;
  assert.equal(assertOf(first).that, "not (spike_runtime.install | bool)");
  assert.equal(
    first.when,
    undefined,
    "the check must run first, before any task that reads or changes the host",
  );
  const runtimes = await readRuntimes();
  for (const name of NAMES) {
    const runtime = runtimes[name] as Runtime;
    const message = interpolate(assertOf(first).fail_msg ?? "", {
      spike_runtime: runtime,
    });
    assert.ok(
      message.includes(
        `${runtime.flag} and ${runtime.flag}_remove are both true`,
      ),
    );
    assert.match(
      message,
      new RegExp(
        `Set ${runtime.flag} to false to remove .*set ${runtime.flag}_remove to false to install`,
      ),
    );
    const at = (file: string): number =>
      main.findIndex(
        (step) =>
          step["ansible.builtin.include_tasks"] === file &&
          step.vars?.["spike_runtime"] ===
            `{{ agent_runner_spike_fast_runtimes.${name} }}`,
      );
    assert.ok(
      at(UNDO_NAME) >= 0 && at(UNDO_NAME) < at(INSTALL_NAME),
      `tasks/main.yaml must include ${UNDO_NAME} of ${name} before ${INSTALL_NAME}, so the failed check stops the install`,
    );
  }
});
