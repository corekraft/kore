import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { findRoot } from "../../src/config/index.js";

export const HOST_DIR = "infra/hosts/vps";
export const PLAYBOOK = `${HOST_DIR}/reboot.yaml`;
const README = `${HOST_DIR}/README.md`;
export const REBOOT_ACTION =
  /systemctl (reboot|kexec)|\bshutdown -r\b|\/sbin\/reboot|ansible\.builtin\.reboot|reboot\.yaml|Automatic-Reboot\s+"true"/;

export async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

export async function hostFiles(): Promise<string[]> {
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

export type Task = { name: string; text: string };

export function tasksIn(playbook: string): Task[] {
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

export function taskNamed(tasks: Task[], name: string): string {
  const task = tasks.find((candidate) => candidate.name === name);
  assert.ok(task, `task "${name}" exists`);
  return task.text;
}

export const STEP = {
  flagOff: "Refuse the reboot while kernel-reboot-in-window is off",
  markerRead: "Read whether an unfinished reboot run left its marker",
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

export const ORDER = [
  STEP.flagOff,
  STEP.markerRead,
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

export const ACTIONS = [
  STEP.stop,
  STEP.markStarted,
  STEP.reboot,
  STEP.restart,
  STEP.nodeReady,
  STEP.releasesReady,
  STEP.clearMarker,
  STEP.done,
];
