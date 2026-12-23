import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function readRole(path: string): Promise<string> {
  return readRoot(join("infra/hosts/vps/roles/k3s", path));
}

function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, `task "${name}" exists`);
  return block;
}

function code(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ");
}

test("the role holds no copy of the window: its defaults declare none, and its tasks read the figures from k3s_maintenance_window", async () => {
  const defaults = await readRole("defaults/main.yaml");
  const tasks = await readRole("tasks/main.yaml");
  assert.doesNotMatch(defaults, /^k3s_maintenance_window:/m);
  assert.doesNotMatch(defaults, /day_of_month:|hour_utc:/);
  assert.doesNotMatch(code(tasks), /hour_utc: \d|day_of_month: \[/);
  assert.match(code(tasks), /k3s_maintenance_window\.hour_utc/);
});

test("the window's data is checked on every run with the window switch on, before any host change, so a malformed window fails at once", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const check = taskBlock(
    tasks,
    "Refuse a maintenance window the role cannot read",
  );
  assert.match(code(check), /^ {2}when: k3s_upgrade_window \| bool$/m);
  assert.match(check, /^ {6}- k3s_maintenance_window is defined$/m);
  assert.match(
    check,
    /^ {6}- k3s_maintenance_window\.weekday in k3s_weekday_numbers$/m,
  );
  assert.match(
    check,
    /^ {6}- k3s_maintenance_window\.hour_utc \| int in range\(0, 24\)$/m,
  );
  assert.match(check, /^ {6}- k3s_maintenance_window\.confirmed is defined$/m);
  assert.doesNotMatch(check, /day_of_month/);
  assert.match(
    oneLine(check),
    /The check runs only while k3s_upgrade_window is true in the VM play/,
  );
  assert.ok(
    tasks.indexOf(
      "- name: Refuse a maintenance window the role cannot read\n",
    ) < tasks.indexOf("- name: Read the k3s data volume\n"),
  );
});

test("the installed version is read before any host change, for the window only, and an install from nothing is not an upgrade", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const read = taskBlock(
    tasks,
    "Read the installed k3s version for the upgrade window",
  );
  assert.match(code(read), /^ {2}check_mode: false$/m);
  assert.match(code(read), /^ {2}changed_when: false$/m);
  assert.match(code(read), /^ {2}when: k3s_upgrade_window \| bool$/m);
  assert.equal(
    tasks.split("- name: Read the installed k3s version\n").length,
    2,
    "the install's read is the only other read of the version",
  );
  assert.ok(
    tasks.indexOf(
      "- name: Read the installed k3s version for the upgrade window\n",
    ) < tasks.indexOf("- name: Read the k3s data volume\n"),
  );
  const upgrade = taskBlock(tasks, "Note whether this run upgrades k3s");
  assert.match(
    code(upgrade),
    /^ {4}k3s_upgrade: "\{\{ k3s_installed_version != '' and k3s_installed_version != k3s_version \}\}"$/m,
  );
  assert.match(code(upgrade), /^ {2}when: k3s_upgrade_window \| bool$/m);
});

test("an upgrade outside the window is refused in check mode too, before any host change, and the refusal names the window and the override", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const refuse = taskBlock(
    tasks,
    "Refuse a k3s upgrade outside the maintenance window",
  );
  assert.match(
    code(refuse),
    /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool$/m,
  );
  assert.match(
    refuse,
    /^ {6}- k3s_in_window \| bool or k3s_outside_window_override \| bool$/m,
  );
  assert.doesNotMatch(refuse, /check_mode/);
  assert.match(refuse, /fail_msg:/);
  assert.match(refuse, /maintenance window/);
  assert.match(refuse, /k3s_maintenance_window\.hour_utc/);
  assert.doesNotMatch(refuse, /day_of_month/);
  assert.match(refuse, /unconfirmed/);
  assert.match(refuse, /-e k3s_outside_window_override=true/);
  const clock = taskBlock(tasks, "Read the host's UTC clock");
  assert.match(code(clock), /^ {2}check_mode: false$/m);
  assert.match(code(clock), /argv:\n {6}- date\n {6}- -u\n {6}- "\+%u %H"/);
  const firstHostChange = tasks.indexOf("- name: Read the k3s data volume\n");
  assert.ok(
    tasks.indexOf(
      "- name: Refuse a k3s upgrade outside the maintenance window\n",
    ) < firstHostChange,
    "the window refusal runs before the data volume is read",
  );
});

test("the window check reads the clock in UTC and matches the weekday and the hour the data names, every week, and reads no day of the month", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const inWindow = taskBlock(
    tasks,
    "Work out whether the clock is inside the k3s maintenance window",
  );
  assert.doesNotMatch(inWindow, /day_of_month/);
  assert.doesNotMatch(code(tasks), /day_of_month/);
  assert.match(
    inWindow,
    /k3s_weekday_numbers\[k3s_maintenance_window\.weekday\]/,
  );
  assert.match(inWindow, /k3s_maintenance_window\.hour_utc/);
  const defaults = await readRole("defaults/main.yaml");
  assert.match(defaults, /^k3s_weekday_numbers:\n {2}monday: 1\n/m);
  assert.match(defaults, /^ {2}sunday: 7$/m);
});

test("the override is off by default, named, and printed when a run uses it to upgrade outside the window", async () => {
  const defaults = await readRole("defaults/main.yaml");
  assert.match(defaults, /^k3s_outside_window_override: false$/m);
  const tasks = await readRole("tasks/main.yaml");
  const say = taskBlock(
    tasks,
    "Say the k3s upgrade is an override outside the window",
  );
  assert.match(
    code(say),
    /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool and not \(k3s_in_window \| bool\) and k3s_outside_window_override \| bool$/m,
  );
  assert.match(say, /OVERRIDE/);
  assert.match(say, /k3s_outside_window_override/);
});

test("both window refusals name the VM play of epyc.yaml as the place that holds the window, and no inventory", async () => {
  const tasks = await readRole("tasks/main.yaml");
  for (const name of [
    "Refuse a maintenance window the role cannot read",
    "Refuse a k3s upgrade outside the maintenance window",
  ]) {
    const block = oneLine(taskBlock(tasks, name));
    assert.match(block, /VM play of infra\/hosts\/vps\/epyc\.yaml/, name);
    assert.doesNotMatch(block, /inventory\.yaml/, name);
  }
});

test("the window refusal names the VM play's k3s_upgrade_window as the switch, since the overlay flag does not reach that play", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const block = oneLine(
    taskBlock(tasks, "Refuse a maintenance window the role cannot read"),
  );
  assert.match(
    block,
    /The check runs only while k3s_upgrade_window is true in the VM play of infra\/hosts\/vps\/epyc\.yaml/,
  );
  assert.match(
    block,
    /sets it false, so the 'k3s-upgrade-window' flag .* does not turn the check on/,
  );
});

test("a pin that skips a minor version is refused before any host change, and no override reaches that check", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const jump = taskBlock(
    tasks,
    "Refuse a k3s jump of more than one minor version",
  );
  assert.match(
    code(jump),
    /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool$/m,
  );
  assert.match(
    jump,
    /^ {6}- "k3s_version\.split\('\.'\)\[0\] == k3s_installed_version\.split\('\.'\)\[0\]"$/m,
  );
  assert.match(
    jump,
    /^ {6}- "\(\(k3s_version\.split\('\.'\)\[1\] \| int\) - \(k3s_installed_version\.split\('\.'\)\[1\] \| int\)\) \| abs <= 1"$/m,
  );
  assert.doesNotMatch(jump, /override/);
  assert.ok(
    tasks.indexOf(
      "- name: Refuse a k3s jump of more than one minor version\n",
    ) < tasks.indexOf("- name: Read the k3s data volume\n"),
  );
});

test("the datastore snapshot is taken before the version change, and is skipped only in check mode", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const dir = taskBlock(tasks, "Create the k3s datastore snapshot directory");
  assert.match(
    code(dir),
    /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool and not ansible_check_mode$/m,
  );
  const snapshot = taskBlock(
    tasks,
    "Snapshot the k3s datastore before the upgrade",
  );
  assert.match(
    code(snapshot),
    /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool and not ansible_check_mode$/m,
  );
  assert.match(code(snapshot), /\/usr\/bin\/python3/);
  assert.match(code(snapshot), /sqlite3\.connect\(sys\.argv\[1\]\)/);
  assert.match(code(snapshot), /source\.backup\(target\)/);
  assert.ok(
    tasks.indexOf("- name: Create the k3s datastore snapshot directory\n") <
      tasks.indexOf("- name: Snapshot the k3s datastore before the upgrade\n"),
  );
  assert.ok(
    tasks.indexOf("- name: Snapshot the k3s datastore before the upgrade\n") <
      tasks.indexOf("- name: Download the pinned k3s installer\n"),
    "the snapshot precedes the installer that changes the version",
  );
  assert.ok(
    tasks.indexOf("- name: Download the pinned k3s installer\n") <
      tasks.indexOf("- name: Install the pinned k3s\n"),
  );
});

test("the datastore copy is the SQLite file k3s keeps, and its snapshots go in a directory on the k3s data volume", async () => {
  const defaults = await readRole("defaults/main.yaml");
  assert.match(
    defaults,
    /^k3s_datastore_path: "\{\{ k3s_data_path \}\}\/k3s\/server\/db\/state\.db"$/m,
  );
  assert.match(
    defaults,
    /^k3s_snapshot_path: "\{\{ k3s_data_path \}\}\/k3s\/pre-upgrade-snapshots"$/m,
  );
});

test("no task drains or cordons the node, and k3s restarts in place through its handler", async () => {
  const tasks = await readRole("tasks/main.yaml");
  assert.doesNotMatch(code(tasks), /\bdrain\b|cordon/i);
  assert.doesNotMatch(tasks, /state: restarted/);
  const handlers = await readRole("handlers/main.yaml");
  assert.match(handlers, /^- name: Restart k3s$/m);
});

test("a run with no k3s upgrade changes nothing new: both reads say changed=0, and each task that changes the host runs only for an upgrade", async () => {
  const tasks = await readRole("tasks/main.yaml");
  for (const name of [
    "Read the installed k3s version for the upgrade window",
    "Read the host's UTC clock",
  ]) {
    assert.match(
      code(taskBlock(tasks, name)),
      /^ {2}changed_when: false$/m,
      name,
    );
  }
  for (const name of [
    "Create the k3s datastore snapshot directory",
    "Snapshot the k3s datastore before the upgrade",
  ]) {
    assert.match(
      code(taskBlock(tasks, name)),
      /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool/m,
      name,
    );
  }
  for (const name of [
    "Refuse a k3s jump of more than one minor version",
    "Refuse a k3s upgrade outside the maintenance window",
  ]) {
    assert.match(
      code(taskBlock(tasks, name)),
      /^ {2}when: k3s_upgrade_window \| bool and k3s_upgrade \| bool$/m,
      name,
    );
  }
});
