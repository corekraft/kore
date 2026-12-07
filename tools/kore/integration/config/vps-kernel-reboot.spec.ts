import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, flagEntry, loadRepository } from "../../src/config/index.js";

const HOST_DIR = "infra/hosts/vps";
const PLAYBOOK = `${HOST_DIR}/reboot.yaml`;

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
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
  override: "Say the reboot is an override outside the window",
  panesInstalled: "Check that the agent pane interface is installed",
  panesDelivered: "Refuse a reboot until the agent pane interface is delivered",
  checkList: "List the steps check mode would take",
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

const ORDER = [
  STEP.flagOff,
  STEP.markerRead,
  STEP.recordedRead,
  STEP.bootRead,
  STEP.recordedWork,
  STEP.resuming,
  STEP.rebootRequired,
  STEP.noRebootRequired,
  STEP.clock,
  STEP.inWindow,
  STEP.outsideWindow,
  STEP.override,
  STEP.panesInstalled,
  STEP.panesDelivered,
  STEP.checkList,
  STEP.stop,
  STEP.markStarted,
  STEP.reboot,
  STEP.restart,
  STEP.nodeReady,
  STEP.releasesReady,
  STEP.clearMarker,
  STEP.done,
];

const ACTIONS = [
  STEP.stop,
  STEP.markStarted,
  STEP.reboot,
  STEP.restart,
  STEP.nodeReady,
  STEP.releasesReady,
  STEP.clearMarker,
  STEP.done,
];

test("the kernel-reboot-in-window flag is declared off in the vps overlay and listed in the flag manifest for vps only", async () => {
  const { environment, flags } = await loadRepository("vps");
  assert.equal(environment.features?.["kernel-reboot-in-window"], false);
  const entry = flagEntry(flags, "kernel-reboot-in-window");
  assert.ok(entry, "the manifest has an entry for the flag");
  assert.equal(entry.kind, "feature");
  assert.deepEqual([...entry.applies], ["vps"]);
  const other = await loadRepository("managed-example");
  assert.equal(
    other.environment.features?.["kernel-reboot-in-window"],
    undefined,
    "managed-example has no kore-vps host, so the flag is not declared there",
  );
});

test("the playbook reads the flag from the vps overlay, and its first step refuses with the flag off before any host read", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.match(
    playbook,
    /^ {4}kernel_reboot_in_window: >-\n {6}\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/vps\/environment\.yaml'\)\n {6}\| from_yaml\)\.features\['kernel-reboot-in-window'\] \| default\(false\) \}\}$/m,
  );
  const tasks = tasksIn(playbook);
  assert.equal(tasks[0]?.name, STEP.flagOff);
  const refuse = taskNamed(tasks, STEP.flagOff);
  assert.match(
    refuse,
    /^ {2}ansible\.builtin\.assert:\n {4}that:\n {6}- kernel_reboot_in_window \| bool$/m,
  );
  assert.match(refuse, /fail_msg:/);
  assert.match(refuse, /kernel-reboot-in-window/);
  assert.match(refuse, /infra\/environments\/vps\/environment\.yaml/);
  assert.doesNotMatch(refuse, /when:/);
});

test("the playbook reboots only when /var/run/reboot-required exists: that file is read in check mode too, and a run with no reboot required is refused", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const read = taskNamed(tasks, STEP.rebootRequired);
  assert.match(
    read,
    /^ {2}ansible\.builtin\.stat:\n {4}path: \/var\/run\/reboot-required$/m,
  );
  assert.match(read, /^ {2}check_mode: false$/m);
  const refuse = taskNamed(tasks, STEP.noRebootRequired);
  assert.match(
    refuse,
    /^ {4}that:\n {6}- kernel_reboot_required\.stat\.exists$/m,
  );
  assert.match(refuse, /reboot-required/);
  assert.match(refuse, /^ {2}when: not \(kernel_reboot_resuming \| bool\)$/m);
});

test("the window is the host's k3s_maintenance_window, read as its weekday and hour_utc in UTC, with no second copy and day_of_month ignored", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const inventory = await readRoot(`${HOST_DIR}/inventory.yaml`);
  assert.match(inventory, /weekday: sunday\n {8}hour_utc: 3\n/);
  const tasks = tasksIn(playbook);
  const clock = taskNamed(tasks, STEP.clock);
  assert.match(clock, /^ {2}check_mode: false$/m);
  assert.match(clock, /argv:\n {6}- date\n {6}- -u\n {6}- "\+%A %H"/);
  const inWindow = taskNamed(tasks, STEP.inWindow);
  assert.match(inWindow, /k3s_maintenance_window\.weekday/);
  assert.match(inWindow, /k3s_maintenance_window\.hour_utc/);
  assert.doesNotMatch(inWindow, /day_of_month/);
  assert.doesNotMatch(playbook, /day_of_month/);
  assert.doesNotMatch(playbook, /hour_utc: \d/);
});

test("a reboot outside the window is refused, the refusal names the window and the override, and the override is off by default", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.match(playbook, /^ {4}kernel_reboot_outside_window_override: false$/m);
  const tasks = tasksIn(playbook);
  const refuse = taskNamed(tasks, STEP.outsideWindow);
  assert.match(
    refuse,
    /^ {4}that:\n {6}- kernel_reboot_clock_in_window \| bool or kernel_reboot_outside_window_override \| bool$/m,
  );
  assert.match(refuse, /k3s_maintenance_window\.weekday/);
  assert.match(refuse, /k3s_maintenance_window\.hour_utc/);
  assert.match(refuse, /confirmed/);
  assert.match(refuse, /-e kernel_reboot_outside_window_override=true/);
});

test("a run that uses the override prints that it is an override, and the debug line runs only in that case", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const say = taskNamed(tasks, STEP.override);
  assert.match(say, /ansible\.builtin\.debug:/);
  assert.match(say, /OVERRIDE/);
  assert.match(
    say,
    /^ {2}when: not \(kernel_reboot_resuming \| bool\) and not \(kernel_reboot_clock_in_window \| bool\) and kernel_reboot_outside_window_override \| bool$/m,
  );
});

test("the override does not bypass the flag or the reboot-required check: both refusals come before the window check and neither reads the override", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const names = tasks.map((task) => task.name);
  assert.ok(names.indexOf(STEP.flagOff) < names.indexOf(STEP.outsideWindow));
  assert.ok(
    names.indexOf(STEP.noRebootRequired) < names.indexOf(STEP.outsideWindow),
  );
  assert.doesNotMatch(taskNamed(tasks, STEP.flagOff), /override/);
  assert.doesNotMatch(taskNamed(tasks, STEP.noRebootRequired), /override/);
});

test("in check mode the playbook lists the stop, reboot and readiness steps and changes nothing: every action is skipped under check mode", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const list = taskNamed(tasks, STEP.checkList);
  assert.match(list, /ansible\.builtin\.debug:/);
  assert.match(list, /^ {2}when: ansible_check_mode$/m);
  assert.match(
    list,
    /Would stop the agent panes: \{\{ kore_agent_panes_command \}\} stop"/,
  );
  assert.doesNotMatch(list, /--yes/);
  for (const phrase of [
    "Would stop the agent panes",
    "Would reboot kore-vps",
    "Would restart the agent panes",
    "Would wait for the node to be Ready",
    "Would wait for every release to be Ready",
  ]) {
    assert.match(list, new RegExp(phrase));
  }
  for (const name of ACTIONS) {
    assert.match(
      taskNamed(tasks, name),
      /^ {2}when: not ansible_check_mode\b/m,
      `task "${name}" is skipped in check mode`,
    );
  }
});

test("the agent panes are stopped before the reboot and restarted after it, and the run stops before the reboot when the pane interface is not delivered", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const tasks = tasksIn(playbook);
  const check = taskNamed(tasks, STEP.panesInstalled);
  assert.match(
    check,
    /^ {2}ansible\.builtin\.stat:\n {4}path: "\{\{ kore_agent_panes_command \}\}"$/m,
  );
  assert.match(check, /^ {2}check_mode: false$/m);
  const refuse = taskNamed(tasks, STEP.panesDelivered);
  assert.match(
    refuse,
    /^ {4}that:\n {6}- kernel_reboot_agent_panes\.stat\.exists$/m,
  );
  assert.match(refuse, /agent-panes/);
  assert.match(refuse, /mise run vps-apply/);
  assert.doesNotMatch(refuse, /Factory delivery loop/);
  assert.match(
    taskNamed(tasks, STEP.stop),
    /^ {6}ansible\.builtin\.command:\n {8}argv:\n {10}- "\{\{ kore_agent_panes_command \}\}"\n {10}- stop\n {6}changed_when: true\n {2}rescue:\n/m,
  );
  assert.doesNotMatch(
    taskNamed(tasks, STEP.stop).split(/^ {2}rescue:\n/m)[0] ?? "",
    /--yes/,
  );
  assert.match(
    taskNamed(tasks, STEP.restart),
    /^ {6}ansible\.builtin\.command:\n {8}argv:\n {10}- "\{\{ kore_agent_panes_command \}\}"\n {10}- restart$/m,
  );
});

test("a live pane makes the stop fail with a rescue that prints the pane names and says what to do next: no --yes, let each pane's creator close it, run the playbook again", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const stop = taskNamed(tasksIn(playbook), STEP.stop);
  assert.match(stop, /^ {2}block:\n/m);
  const at = stop.search(/^ {2}rescue:\n/m);
  assert.notEqual(at, -1, "the stop task has a rescue");
  const rescue = stop.slice(at);
  assert.match(
    rescue,
    /^ {4}- name: .+\n {6}ansible\.builtin\.fail:\n {8}msg: >-\n/m,
  );
  assert.match(
    rescue,
    /ansible_failed_result\.stderr \| default\('', true\) \| trim/,
  );
  assert.match(
    rescue,
    /Do not add --yes, let each pane's creator close it, then run the playbook again/,
  );
  assert.match(
    rescue,
    /https:\/\/github\.com\/corekraft\/kore\/issues\/3634/,
    "the consent issue is linked",
  );
  assert.doesNotMatch(
    rescue,
    /#\d+/,
    "new text names an issue by title, not number",
  );
});

test("the stop rescue prints the failure's message and standard error; only the consent refusal gets the no --yes advice, and any other failure names its cause and says to run the playbook again", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const stop = taskNamed(tasksIn(playbook), STEP.stop);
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
    /Do not add --yes, let each pane's creator close it, then run the playbook again/,
  );
  assert.match(
    other,
    /^ {6}when: .*'Rerun with --yes' not in .*ansible_failed_result\.stderr/m,
    "every other failure takes the other branch",
  );
  assert.doesNotMatch(
    other,
    /Do not add --yes|let each pane's creator close it/,
    "no --yes advice for other failures",
  );
  assert.match(other, /correct the cause it names/);
  assert.match(other, /run the playbook again/);
});

test("the steps run in the order the ticket names: refusals, stop, reboot, restart, node Ready, every release Ready, then success", async () => {
  const playbook = await readRoot(PLAYBOOK);
  const names = tasksIn(playbook).map((task) => task.name);
  assert.deepEqual(names, ORDER);
});

test("unattended-upgrades is not given a reboot here either: the reboot playbook names no apt setting", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.doesNotMatch(playbook, /unattended|20auto-upgrades|Automatic-Reboot/);
});

test("the reboot playbook carries no comments", async () => {
  const playbook = await readRoot(PLAYBOOK);
  assert.doesNotMatch(playbook, /^\s*#/m);
  assert.doesNotMatch(playbook, / #/);
});
