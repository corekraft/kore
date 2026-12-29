import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const flagName = "agent-runner-fstrim-four-hours";
const flagVariable = "agents_housekeeping_fstrim_four_hours_flag";
const flagWhen = `${flagVariable} | bool`;
const roleDir = "infra/hosts/vps/roles/agents-housekeeping";
const timerDropIn = "/etc/systemd/system/fstrim.timer.d/override.conf";
const serviceDropIn = "/etc/systemd/system/fstrim.service.d/override.conf";
const newTasks = [
  "Make the drop-in directories of the fstrim units",
  "Write the fstrim timer drop-in that runs every four hours",
  "Write the fstrim service drop-in that trims the root filesystem at low priority",
  "Reload systemd before the fstrim units start",
  "Reload systemd so the fstrim units read their drop-ins",
  "Restart the fstrim timer, so its loaded schedule matches the drop-in",
];
const flagOffWhen = `not ${flagVariable} | bool`;
const readLoadedTask =
  "Read the loaded drop-ins of the fstrim units while the flag is off";
const removeTask = "Remove the fstrim drop-ins while the flag is off";
const reloadAfterRemoval =
  "Reload systemd after the fstrim drop-ins are removed";
const restartWhileOff =
  "Restart the fstrim timer while the flag is off, so it returns to its weekly schedule";
const drainWhen = `${flagOffWhen} and (agents_housekeeping_fstrim_drop_in_removal.changed or agents_housekeeping_loaded_drop_ins.stdout is search('fstrim.(timer|service).d/override'))`;

type Task = {
  name: string;
  when?: unknown;
  loop?: unknown;
  "ansible.builtin.file"?: { path?: string; state?: string };
  "ansible.builtin.systemd_service"?: {
    daemon_reload?: boolean;
    name?: string;
    state?: string;
  };
};
type Play = { hosts: string; vars?: Record<string, unknown> };

async function readParsed(path: string): Promise<unknown> {
  return parse(await readFile(join(await findRoot(), path), "utf8"));
}

function findFlagEntry(node: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findFlagEntry(item);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
  if (node !== null && typeof node === "object") {
    const record = node as Record<string, unknown>;
    if (record.name === flagName) {
      return record;
    }
    for (const value of Object.values(record)) {
      const found = findFlagEntry(value);
      if (found !== undefined) {
        return found;
      }
    }
  }
  return undefined;
}

function taskNamed(tasks: Task[], name: string): Task {
  const task = tasks.find((candidate) => candidate.name === name);
  assert.ok(task, `the role has no task named "${name}"`);
  return task;
}

test("the flag is declared in the catalog for prod alone, so the prod overlay may set it", async () => {
  const entry = findFlagEntry(await readParsed("infra/catalog/flags.yaml"));
  assert.ok(
    entry,
    `add ${flagName} to infra/catalog/flags.yaml with kind feature and applies prod`,
  );
  assert.equal(entry.kind, "feature");
  assert.deepEqual(entry.applies, ["prod"]);
});

test("the prod overlay sets the flag false, so the drop-ins stay off until the live run", async () => {
  const overlay = (await readParsed(
    "infra/environments/prod/environment.yaml",
  )) as { features: Record<string, unknown> };
  assert.equal(overlay.features[flagName], false);
});

test("the role default keeps the flag false, so a play that does not read the overlay stays off", async () => {
  const defaults = (await readParsed(
    `${roleDir}/defaults/main.yaml`,
  )) as Record<string, unknown>;
  assert.equal(defaults[flagVariable], false);
});

test("the kore-agent-runner play reads the flag from the prod overlay, with default false", async () => {
  const plays = (await readParsed("infra/hosts/vps/epyc.yaml")) as Play[];
  const play = plays.find(
    (candidate) => candidate.hosts === "kore-agent-runner",
  );
  assert.ok(play, "the epyc play has no kore-agent-runner play");
  const read = play.vars?.[flagVariable];
  assert.ok(typeof read === "string", "the play sets no flag read");
  assert.match(read, /environments\/prod\/environment\.yaml/);
  assert.match(
    read,
    new RegExp(`features\\['${flagName}'\\] \\| default\\(false\\)`),
  );
});

test("with the flag off, every new drop-in task in the role is skipped", async () => {
  const tasks = (await readParsed(`${roleDir}/tasks/main.yaml`)) as Task[];
  for (const name of newTasks) {
    assert.equal(
      taskNamed(tasks, name).when,
      flagWhen,
      `the task "${name}" must run only when ${flagWhen}`,
    );
  }
});

test("with the flag off, the role removes both drop-ins, reloads systemd and restarts fstrim.timer, so the stock units return", async () => {
  const tasks = (await readParsed(`${roleDir}/tasks/main.yaml`)) as Task[];
  assert.equal(taskNamed(tasks, readLoadedTask).when, flagOffWhen);
  const removal = taskNamed(tasks, removeTask);
  assert.equal(removal.when, flagOffWhen);
  assert.equal(removal["ansible.builtin.file"]?.path, "{{ item }}");
  assert.equal(removal["ansible.builtin.file"]?.state, "absent");
  assert.deepEqual(removal.loop, [timerDropIn, serviceDropIn]);
  assert.equal(
    taskNamed(tasks, reloadAfterRemoval)["ansible.builtin.systemd_service"]
      ?.daemon_reload,
    true,
  );
  const restart = taskNamed(tasks, restartWhileOff)[
    "ansible.builtin.systemd_service"
  ];
  assert.equal(restart?.name, "fstrim.timer");
  assert.equal(restart?.state, "restarted");
});

test("with the flag off on a host with no drop-in loaded, the role neither reloads systemd nor restarts fstrim.timer", async () => {
  const tasks = (await readParsed(`${roleDir}/tasks/main.yaml`)) as Task[];
  assert.equal(
    taskNamed(tasks, reloadAfterRemoval).when,
    drainWhen,
    "the reload must wait for a removal or for a drop-in a unit still has loaded",
  );
  assert.equal(
    taskNamed(tasks, restartWhileOff).when,
    drainWhen,
    "the restart must wait for a removal or for a drop-in a unit still has loaded",
  );
});

test("with the flag off, the role still enables and starts fstrim.timer, which keeps its stock schedule", async () => {
  const tasks = (await readParsed(`${roleDir}/tasks/main.yaml`)) as Task[];
  const enable = taskNamed(tasks, "Enable and start the fstrim timer");
  assert.equal(
    enable.when,
    undefined,
    "the enable task must run with the flag off",
  );
});
