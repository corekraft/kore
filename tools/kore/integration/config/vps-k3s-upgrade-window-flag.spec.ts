import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { flagEntry, findRoot, loadRepository } from "../../src/config/index.js";

// Docs: docs/decisions/0148-a-flag-manifest-declares-each-flags-kind-environments-and-prerequisites.md
// and docs/decisions/0151-host-and-k3s-changes-follow-the-same-safety-patterns-and-run-in-a-maintenance-window.md

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function readRole(path: string): Promise<string> {
  return readRoot(join("infra/hosts/vps/roles/k3s", path));
}

/** The text of one task, from its name line to the next task. */
function taskBlock(tasks: string, name: string): string {
  const block = tasks.split(`- name: ${name}\n`)[1]?.split("\n- name:")[0];
  assert.ok(block, `task "${name}" exists`);
  return block;
}

/** The text without its comment lines, so a word in a comment is not an action. */
function code(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
}

/** Every task of a task file, by name, in file order. */
function tasksOf(tasks: string): { name: string; text: string }[] {
  return ("\n" + tasks)
    .split("\n- name: ")
    .slice(1)
    .map((chunk) => {
      const [name = "", ...body] = chunk.split("\n");
      return { name, text: body.join("\n") };
    });
}

/**
 * The k3s role's tasks today, in order. With k3s-upgrade-window off the role runs exactly
 * these, so the window adds nothing a flag-off run can see.
 */
const TODAYS_TASKS = [
  "Refuse kubelet reserves the overlay does not declare",
  "Refuse an eviction floor at or below the kubelet default",
  "Read the k3s data volume",
  "Create the k3s data volume",
  "Read the k3s data volume's filesystem",
  "Format the k3s data volume",
  "Mount the k3s data volume at boot",
  "Mount the k3s data volume",
  "Create the k3s configuration directory",
  "Configure k3s",
  "Look for the controller's kubeconfig",
  "Look for the registry's TLS Secret on the cluster",
  "Note whether the registry is deployed yet",
  "Say the controller's kubeconfig is missing",
  "Say the registry is not deployed yet",
  "Read the registry's public CA from the cluster",
  "Refuse a registry CA that is not a bare certificate",
  "Install the registry's public CA on the node",
  "Trust the registry's CA in k3s",
  "Create the k3s service drop-in directory",
  "Give k3s priority over the agents VM",
  "Download the pinned k3s installer",
  "Read the installed k3s version",
  "Install the pinned k3s",
  "Flush pending k3s restarts",
  "Wait for the node to be Ready",
  "Create the k3s auto-deploy directory",
  "Publish the host's addresses to the cluster",
  "Read the cluster kubeconfig",
  "Write the kubeconfig on the controller",
];

/** The tasks the upgrade window adds. Each runs only with the k3s-upgrade-window flag on. */
const WINDOW_TASKS = [
  "Refuse a maintenance window the role cannot read",
  "Read the installed k3s version for the upgrade window",
  "Look for the k3s binary",
  "Note the k3s version this run finds installed",
  "Refuse a k3s version the upgrade window cannot read",
  "Note whether this run upgrades k3s",
  "Refuse a k3s jump of more than one minor version",
  "Read the host's UTC clock",
  "Work out whether the clock is inside the k3s maintenance window",
  "Refuse a k3s upgrade outside the maintenance window",
  "Say the k3s upgrade is an override outside the window",
  "Create the k3s datastore snapshot directory",
  "Snapshot the k3s datastore before the upgrade",
];

test("the k3s-upgrade-window flag is off in the vps overlay, read into the role from it, and listed in the flag manifest for vps only", async () => {
  const defaults = await readRole("defaults/main.yaml");
  assert.match(
    defaults,
    /^k3s_upgrade_window: "\{\{ k3s_vps_environment\.features\['k3s-upgrade-window'\] \| default\(false\) \}\}"$/m,
  );
  const { environment, flags } = await loadRepository("vps");
  assert.equal(environment.features?.["k3s-upgrade-window"], false);
  const entry = flagEntry(flags, "k3s-upgrade-window");
  assert.ok(entry, "the manifest has an entry for the flag");
  assert.equal(entry.kind, "feature");
  assert.deepEqual([...entry.applies], ["vps"]);
  const other = await loadRepository("managed-example");
  assert.equal(
    other.environment.features?.["k3s-upgrade-window"],
    undefined,
    "managed-example has no k3s host role, so the flag is not declared there",
  );
});

test("with the flag off the role runs today's tasks in today's order: the window adds tasks only behind the flag, and the installed version is read where it is today", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const all = tasksOf(tasks);
  const today = all
    .filter((task) => !code(task.text).includes("k3s_upgrade_window"))
    .map((task) => task.name);
  assert.deepEqual(today, TODAYS_TASKS);
  for (const name of WINDOW_TASKS) {
    const task = all.find((t) => t.name === name);
    assert.ok(task, `task "${name}" exists`);
    assert.match(
      code(task.text),
      /^ {2}when: k3s_upgrade_window \| bool/m,
      `task "${name}" is gated by the flag`,
    );
  }
  assert.equal(
    taskBlock(tasks, "Read the installed k3s version"),
    [
      "  ansible.builtin.command: k3s --version",
      "  register: k3s_installed",
      "  changed_when: false",
      "  failed_when: false",
      "  check_mode: false",
      "",
    ].join("\n"),
    "the read is today's task, unchanged, and sits before the install",
  );
  assert.equal(
    taskBlock(tasks, "Install the pinned k3s"),
    [
      '  ansible.builtin.command: "/usr/local/lib/k3s-install-{{ k3s_version }}.sh"',
      "  environment:",
      '    INSTALL_K3S_VERSION: "{{ k3s_version }}"',
      "  when: k3s_version not in (k3s_installed.stdout | default(''))",
      "  changed_when: true",
      "",
    ].join("\n"),
    "the install is today's task, unchanged",
  );
});

test("with the flag on and k3s installed, a version the pattern cannot read stops the run before any host change, with an actionable message rather than skipping the checks", async () => {
  const tasks = await readRole("tasks/main.yaml");
  const binary = taskBlock(tasks, "Look for the k3s binary");
  assert.match(code(binary), /^ {4}path: "\{\{ k3s_binary_path \}\}"$/m);
  const defaults = await readRole("defaults/main.yaml");
  assert.match(defaults, /^k3s_binary_path: \/usr\/local\/bin\/k3s$/m);
  const refuse = taskBlock(
    tasks,
    "Refuse a k3s version the upgrade window cannot read",
  );
  assert.match(
    code(refuse),
    /^ {2}when: k3s_upgrade_window \| bool and k3s_binary\.stat\.exists$/m,
  );
  assert.match(code(refuse), /^ {6}- k3s_installed_version != ''$/m);
  assert.match(refuse, /fail_msg:/);
  assert.match(refuse, /k3s --version/);
  assert.match(refuse, /k3s-upgrade-window/);
  assert.ok(
    tasks.indexOf("- name: Note the k3s version this run finds installed\n") <
      tasks.indexOf(
        "- name: Refuse a k3s version the upgrade window cannot read\n",
      ),
    "the version is parsed before the refusal reads it",
  );
  assert.ok(
    tasks.indexOf(
      "- name: Refuse a k3s version the upgrade window cannot read\n",
    ) < tasks.indexOf("- name: Note whether this run upgrades k3s\n"),
    "the refusal runs before the upgrade decision, so no check is skipped",
  );
  assert.ok(
    tasks.indexOf(
      "- name: Refuse a k3s version the upgrade window cannot read\n",
    ) < tasks.indexOf("- name: Read the k3s data volume\n"),
    "the refusal runs before any host change",
  );
});
