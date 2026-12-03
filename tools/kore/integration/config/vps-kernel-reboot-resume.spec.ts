import assert from "node:assert/strict";
import { test } from "vitest";
import {
  PLAYBOOK,
  readRoot,
  STEP,
  taskNamed,
  tasksIn,
} from "./vps-kernel-reboot-support.js";

test("an unfinished reboot run leaves a marker under /var/lib after the panes stop and before the reboot starts, and removes it only once the node and every release are Ready", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.match(
    playbook,
    /^ {4}kore_kernel_reboot_marker: \/var\/lib\/[a-z.-]+$/m,
  );
  const tasks = tasksIn(playbook);
  const mark = taskNamed(tasks, STEP.markStarted);
  assert.match(
    mark,
    /^ {2}ansible\.builtin\.file:\n {4}path: "\{\{ kore_kernel_reboot_marker \}\}"\n {4}state: touch\n {4}mode: "0600"$/m,
  );
  const clear = taskNamed(tasks, STEP.clearMarker);
  assert.match(
    clear,
    /^ {2}ansible\.builtin\.file:\n {4}path: "\{\{ kore_kernel_reboot_marker \}\}"\n {4}state: absent$/m,
  );
  assert.match(clear, /^ {2}when: not ansible_check_mode$/m);
  const names = tasks.map((task) => task.name);
  assert.ok(names.indexOf(STEP.stop) < names.indexOf(STEP.markStarted));
  assert.ok(names.indexOf(STEP.markStarted) < names.indexOf(STEP.reboot));
  assert.ok(names.indexOf(STEP.nodeReady) < names.indexOf(STEP.clearMarker));
  assert.ok(
    names.indexOf(STEP.releasesReady) < names.indexOf(STEP.clearMarker),
  );
});

test("a rerun with the marker resumes at the pane restart: the refusals, the stop, the marker and the reboot are skipped, so the host is not rebooted again", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const read = taskNamed(tasks, STEP.markerRead);
  assert.match(
    read,
    /^ {2}ansible\.builtin\.stat:\n {4}path: "\{\{ kore_kernel_reboot_marker \}\}"$/m,
  );
  assert.match(read, /^ {2}check_mode: false$/m);
  const resuming = taskNamed(tasks, STEP.resuming);
  assert.match(
    resuming,
    /^ {2}ansible\.builtin\.set_fact:\n {4}kernel_reboot_resuming: "\{\{ kernel_reboot_marker\.stat\.exists \| bool \}\}"$/m,
  );
  for (const name of [
    STEP.noRebootRequired,
    STEP.clock,
    STEP.inWindow,
    STEP.outsideWindow,
  ]) {
    assert.match(
      taskNamed(tasks, name),
      /^ {2}when: not \(kernel_reboot_resuming \| bool\)$/m,
      `task "${name}" is skipped on a resumed run`,
    );
  }
  for (const name of [STEP.stop, STEP.markStarted, STEP.reboot]) {
    assert.match(
      taskNamed(tasks, name),
      /^ {2}when: not ansible_check_mode and not \(kernel_reboot_resuming \| bool\)$/m,
      `task "${name}" is skipped on a resumed run`,
    );
  }
  for (const name of [
    STEP.flagOff,
    STEP.restart,
    STEP.nodeReady,
    STEP.releasesReady,
  ]) {
    assert.doesNotMatch(
      taskNamed(tasks, name),
      /kernel_reboot_resuming/,
      `task "${name}" runs on a resumed run too`,
    );
  }
});

test("a node that does not become Ready after the reboot fails with its Ready reason and the next step, not a raw status", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const wait = taskNamed(tasks, STEP.nodeReady);
  const flat = wait.replace(/\s+/g, " ");
  assert.match(wait, /^ {2}block:$/m);
  assert.match(wait, /^ {2}rescue:$/m);
  assert.match(
    wait,
    /jsonpath=\{\.status\.conditions\[\?\(@\.type=="Ready"\)\]\.reason\}: \{\.status\.conditions\[\?\(@\.type=="Ready"\)\]\.message\}/,
  );
  assert.match(flat, /Ready is \{\{ kernel_reboot_node\.stdout/);
  assert.match(flat, /reason \{\{ kernel_reboot_node_cause\.stdout/);
  assert.match(flat, /k3s kubectl describe node/);
  assert.match(flat, /run this playbook again/);
  assert.match(flat, /resumes without rebooting/);
});

test("a release that is not Ready after the reboot fails with the command that shows it and the next step, not a raw return code", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const wait = taskNamed(tasks, STEP.releasesReady);
  const flat = wait.replace(/\s+/g, " ");
  assert.match(wait, /^ {2}block:$/m);
  assert.match(wait, /^ {2}rescue:$/m);
  assert.match(flat, /kore platform status --environment vps --json/);
  assert.match(flat, /exited \{\{ kernel_reboot_releases\.rc/);
  assert.match(flat, /run this playbook again/);
  assert.match(flat, /resumes without rebooting/);
});

test("success is reported only after the node and every release are Ready, using the existing node read and the kore platform status check", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const node = taskNamed(tasks, STEP.nodeReady);
  assert.match(
    node,
    /jsonpath=\{\.status\.conditions\[\?\(@\.type=="Ready"\)\]\.status\}/,
  );
  assert.match(node, /until: kernel_reboot_node\.stdout == "True"/);
  const releases = taskNamed(tasks, STEP.releasesReady);
  assert.match(releases, /^\s+- platform$/m);
  assert.match(releases, /^\s+- status$/m);
  assert.match(releases, /^\s+- --environment$/m);
  assert.match(releases, /^\s+- vps$/m);
  assert.match(releases, /^\s+- --json$/m);
  assert.match(releases, /delegate_to: localhost/);
  assert.match(releases, /until: kernel_reboot_releases\.rc == 0/);
  const report = taskNamed(tasks, STEP.done);
  assert.match(report, /ansible\.builtin\.debug:/);
  assert.match(report, /every release Ready/);
});
