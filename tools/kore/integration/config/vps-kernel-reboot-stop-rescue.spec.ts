import assert from "node:assert/strict";
import { test } from "vitest";
import {
  PLAYBOOK,
  readRoot,
  taskNamed,
  tasksIn,
} from "./vps-kernel-reboot-support.js";

const STOP = "Stop the agent panes before the reboot";

test("the stop rescue prints the failure's message and standard error; only the consent refusal gets the no --yes advice, and any other failure names its cause and says to run the playbook again", async () => {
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
    /^ {6}when: .*'Rerun with --yes' in .*ansible_failed_result\.stderr/m,
    "the consent advice is gated on the consent refusal in standard error",
  );
  assert.match(
    refusal,
    /^ {6}when: .*'which this session did not create' in .*ansible_failed_result\.stderr/m,
    "a refusal for another session's pane gets the same advice, since it names no --yes",
  );
  assert.match(
    refusal,
    /Do not add --yes, let each pane's creator close it, then run the playbook again/,
  );
  assert.match(
    other,
    /^ {6}when: .*'Rerun with --yes' not in .*ansible_failed_result\.stderr/m,
    "every other failure takes the other branch",
  );
  assert.match(
    other,
    /^ {6}when: .*'which this session did not create' not in .*ansible_failed_result\.stderr/m,
    "the other branch takes no refusal for another session's pane",
  );
  assert.doesNotMatch(
    other,
    /Do not add --yes|let each pane's creator close it/,
    "no --yes advice for other failures",
  );
  assert.match(other, /correct the cause it names/);
  assert.match(other, /run the playbook again/);
});
