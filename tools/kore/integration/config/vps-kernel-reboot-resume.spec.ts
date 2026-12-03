import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const HOST_DIR = "infra/hosts/vps";
const PLAYBOOK = `${HOST_DIR}/reboot.yaml`;
const README = `${HOST_DIR}/README.md`;
const REBOOT_ACTION =
  /systemctl (reboot|kexec)|\bshutdown -r\b|\/sbin\/reboot|ansible\.builtin\.reboot|reboot\.yaml|Automatic-Reboot\s+"true"/;

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function hostFiles(): Promise<string[]> {
  const root = await findRoot();
  const entries = await readdir(join(root, HOST_DIR), {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter((path) => path !== PLAYBOOK && path !== README);
}

type Task = { name: string; text: string };

function tasksIn(playbook: string): Task[] {
  const section = playbook.split("\n  tasks:\n")[1];
  assert.ok(section, "the play declares its tasks");
  const dedented = section
    .split("\n")
    .map((line) => line.replace(/^ {4}/, ""))
    .join("\n");
  return ("\n" + dedented)
    .split("\n- name: ")
    .slice(1)
    .map((chunk) => {
      const [name = "", ...body] = chunk.split("\n");
      return { name, text: body.join("\n") };
    });
}

function taskNamed(tasks: Task[], name: string): string {
  const task = tasks.find((candidate) => candidate.name === name);
  assert.ok(task, `task "${name}" exists`);
  return task.text;
}

const STEP = {
  flagOff: "Refuse the reboot while kernel-reboot-in-window is off",
  markerRead: "Read whether an unfinished reboot run left its marker",
  recordedRead: "Read the boot id the unfinished run recorded",
  bootRead: "Read the host's boot id",
  recordedWork: "Work out the boot id the unfinished run recorded",
  resuming: "Work out whether this run resumes an unfinished reboot",
  rebootRequired: "Read whether a kernel update left a reboot required",
  noRebootRequired: "Refuse a run when no reboot is required",
  clock: "Read the host's UTC clock",
  inWindow: "Work out whether the clock is inside the maintenance window",
  outsideWindow: "Refuse a reboot outside the maintenance window",
  stop: "Stop the agent panes before the reboot",
  markStarted: "Mark the reboot as started",
  reboot: "Reboot kore-vps",
  restart: "Restart the agent panes after the reboot",
  nodeReady: "Wait for the node to be Ready",
  releasesReady: "Wait for every release to be Ready",
  clearMarker:
    "Clear the unfinished-run marker once the node and every release are Ready",
  done: "Report the reboot as done once the node and every release are Ready",
};

test("the reboot playbook is run by an operator and nothing schedules it: site.yaml does not import it, and no file under infra/hosts/vps other than the playbook and its README reboots the host or names the playbook", async () => {
  const site = await readRoot(`${HOST_DIR}/site.yaml`);
  assert.doesNotMatch(site, /reboot/);
  const files = await hostFiles();
  assert.ok(
    files.includes(`${HOST_DIR}/roles/base/tasks/main.yaml`),
    "the scan reads the base role",
  );
  assert.ok(files.length > 10, "the scan reads the host's files");
  for (const path of files) {
    assert.doesNotMatch(
      await readRoot(path),
      REBOOT_ACTION,
      `${path} does not reboot the host or name the reboot playbook`,
    );
  }
});

test("an unfinished reboot run leaves a marker under /var/lib after the panes stop and before the reboot starts, recording the running boot id, and removes it only once the node and every release are Ready", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.match(
    playbook,
    /^ {4}kore_kernel_reboot_marker: \/var\/lib\/[a-z.-]+$/m,
  );
  const tasks = tasksIn(playbook);
  const mark = taskNamed(tasks, STEP.markStarted);
  assert.match(
    mark,
    /^ {2}ansible\.builtin\.copy:\n {4}dest: "\{\{ kore_kernel_reboot_marker \}\}"\n {4}content: "\{\{ kernel_reboot_boot\.stdout \| trim \}\}"\n {4}mode: "0600"$/m,
  );
  const clear = taskNamed(tasks, STEP.clearMarker);
  assert.match(
    clear,
    /^ {2}ansible\.builtin\.file:\n {4}path: "\{\{ kore_kernel_reboot_marker \}\}"\n {4}state: absent$/m,
  );
  assert.match(clear, /^ {2}when: not ansible_check_mode$/m);
  const names = tasksIn(playbook).map((task) => task.name);
  assert.ok(names.indexOf(STEP.stop) < names.indexOf(STEP.markStarted));
  assert.ok(names.indexOf(STEP.markStarted) < names.indexOf(STEP.reboot));
  assert.ok(names.indexOf(STEP.nodeReady) < names.indexOf(STEP.clearMarker));
  assert.ok(
    names.indexOf(STEP.releasesReady) < names.indexOf(STEP.clearMarker),
  );
});

test("a rerun resumes at the pane restart only when the boot id the marker recorded differs from the running boot id, so a reboot that never happened is run again", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const read = taskNamed(tasks, STEP.markerRead);
  assert.match(
    read,
    /^ {2}ansible\.builtin\.stat:\n {4}path: "\{\{ kore_kernel_reboot_marker \}\}"$/m,
  );
  assert.match(read, /^ {2}check_mode: false$/m);
  const recorded = taskNamed(tasks, STEP.recordedRead);
  assert.match(
    recorded,
    /^ {2}ansible\.builtin\.slurp:\n {4}src: "\{\{ kore_kernel_reboot_marker \}\}"$/m,
  );
  assert.match(recorded, /^ {2}when: kernel_reboot_marker\.stat\.exists$/m);
  assert.match(recorded, /^ {2}check_mode: false$/m);
  const boot = taskNamed(tasks, STEP.bootRead);
  assert.match(
    boot,
    /^ {2}ansible\.builtin\.command:\n {4}argv:\n {6}- cat\n {6}- \/proc\/sys\/kernel\/random\/boot_id$/m,
  );
  assert.match(boot, /^ {2}check_mode: false$/m);
  assert.match(boot, /^ {2}changed_when: false$/m);
  const parsed = taskNamed(tasks, STEP.recordedWork);
  assert.match(
    parsed,
    /^ {2}ansible\.builtin\.set_fact:\n {4}kernel_reboot_recorded_boot_id: "\{\{ kernel_reboot_marker_content\.content \| b64decode \| trim if kernel_reboot_marker\.stat\.exists else '' \}\}"$/m,
  );
  const resuming = taskNamed(tasks, STEP.resuming);
  assert.match(
    resuming,
    /^ {2}ansible\.builtin\.set_fact:\n {4}kernel_reboot_resuming: "\{\{ kernel_reboot_recorded_boot_id \| length > 0 and kernel_reboot_recorded_boot_id != \(kernel_reboot_boot\.stdout \| trim\) \}\}"$/m,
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

test("a reboot that fails or times out names the cause and the next step and keeps the marker, instead of ending with a raw error", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const reboot = taskNamed(tasks, STEP.reboot);
  const flat = reboot.replace(/\s+/g, " ");
  assert.match(reboot, /^ {2}block:$/m);
  assert.match(reboot, /^ {2}rescue:$/m);
  assert.match(reboot, /ansible\.builtin\.reboot:\n {8}reboot_timeout: 900/);
  assert.match(flat, /ansible_failed_result\.msg/);
  assert.match(flat, /The reboot marker is kept/);
  assert.match(flat, /run this playbook again/);
});

test("a failed agent pane restart after the reboot names the cause and the next step and keeps the marker", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const restart = taskNamed(tasks, STEP.restart);
  const flat = restart.replace(/\s+/g, " ");
  assert.match(restart, /^ {2}block:$/m);
  assert.match(restart, /^ {2}rescue:$/m);
  assert.match(
    restart,
    /^ {6}ansible\.builtin\.command:\n {8}argv:\n {10}- "\{\{ kore_agent_panes_command \}\}"\n {10}- restart$/m,
  );
  assert.match(flat, /ansible_failed_result\.stderr/);
  assert.match(flat, /The reboot marker is kept/);
  assert.match(flat, /resumes without rebooting/);
});

test("a node that does not become Ready after the reboot fails with its Ready reason, the stderr of the read, and the next step, not a raw status", async () => {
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
  assert.match(flat, /kernel_reboot_node_cause\.stderr/);
  assert.match(flat, /k3s kubectl describe node/);
  assert.match(flat, /systemctl status k3s/);
  assert.match(flat, /journalctl -u k3s/);
  assert.match(flat, /run this playbook again/);
  assert.match(flat, /resumes without rebooting/);
});

test("a release that is not Ready after the reboot fails with the command that shows it, its stderr, and the next step, not a raw return code", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const wait = taskNamed(tasks, STEP.releasesReady);
  const flat = wait.replace(/\s+/g, " ");
  assert.match(wait, /^ {2}block:$/m);
  assert.match(wait, /^ {2}rescue:$/m);
  assert.match(flat, /kore platform status --environment vps --json/);
  assert.match(flat, /exited \{\{ kernel_reboot_releases\.rc/);
  assert.match(flat, /kernel_reboot_releases\.stderr/);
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

test("the README documents the unfinished-run marker, what a rerun resumes and skips, and how to discard the marker", async () => {
  const readme = await readRoot(README);
  assert.match(readme, /\/var\/lib\/kore-kernel-reboot\.unfinished/);
  assert.match(readme, /boot id/);
  assert.match(readme, /resumes/);
  assert.match(readme, /skips/);
  assert.match(readme, /discard/);
});

test("unattended-upgrades is not given a reboot here either: the reboot playbook names no apt setting", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.doesNotMatch(playbook, /unattended|20auto-upgrades|Automatic-Reboot/);
});
