import assert from "node:assert/strict";
import { test } from "vitest";
import {
  PLAYBOOK,
  readRoot,
  taskNamed,
  tasksIn,
} from "./vps-kernel-reboot-support.js";

const STOP = "Stop the agent panes before the reboot";

test("the stop rescue prints the failure's message and standard error; only the two pane-stop refusals get the no --yes advice, and any other failure names its cause and says to run the playbook again", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const stop = taskNamed(tasksIn(playbook), STOP);
  const at = stop.search(/^ {2}rescue:\n/m);
  assert.notEqual(at, -1, "the stop task has a rescue");
  const [refusal, other, ...extra] = stop
    .slice(at)
    .split(/^ {4}- name: /m)
    .slice(1);
  assert.ok(refusal !== undefined && other !== undefined, "two rescue tasks");
  assert.equal(extra.length, 0, "the rescue has exactly two tasks");
  for (const task of [refusal, other]) {
    assert.match(
      task,
      /ansible_failed_result\.msg \| default\('no message', true\)/,
      "the rescue prints the failure message",
    );
    assert.match(
      task,
      /ansible_failed_result\.stderr \| default\('', true\) \| trim/,
      "the rescue prints the standard error",
    );
  }
  assert.match(
    refusal,
    /^ {6}when: .*'Rerun with --yes' in .*ansible_failed_result\.stderr.* or 'which this session did not create' in .*ansible_failed_result\.stderr/m,
    "the consent advice is gated on either refusal in standard error: the consent refusal or the refusal to stop a pane another session created",
  );
  assert.match(
    refusal,
    /Do not add --yes, let each pane's creator close it, then run the playbook again/,
  );
  assert.match(
    other,
    /^ {6}when: .*'Rerun with --yes' not in .*ansible_failed_result\.stderr.* and 'which this session did not create' not in .*ansible_failed_result\.stderr/m,
    "every failure that is neither refusal takes the other branch",
  );
  assert.doesNotMatch(
    other,
    /Do not add --yes|let each pane's creator close it/,
    "no --yes advice for other failures",
  );
  assert.match(other, /correct the cause it names/);
  assert.match(other, /run the playbook again/);
});

test("the rescue's gate texts are refusals the stop prints: the consent and foreign refusals carry them, and no window refusal carries either, so each window refusal takes the cause branch", async () => {
  const stopCore = await readRoot("tools/harness/src/session/panes-core.ts");
  const windowCheck = await readRoot(
    "tools/harness/src/session/panes-window-check.ts",
  );
  for (const gate of [
    "Rerun with --yes",
    "which this session did not create",
  ]) {
    assert.ok(
      stopCore.includes(gate),
      `the stop prints a refusal with "${gate}"`,
    );
    assert.ok(
      !windowCheck.includes(gate),
      `no window refusal carries "${gate}"`,
    );
  }
});
