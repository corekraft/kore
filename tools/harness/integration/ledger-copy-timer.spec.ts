import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROLE = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../../infra/hosts/vps/roles/agents",
);
const read = (path: string): string => readFileSync(join(ROLE, path), "utf8");

const SERVICE = "templates/kore-ledger-copy.service.j2";
const TIMER = "files/kore-ledger-copy.timer";
const INFRA = resolve(ROLE, "../../../..");
const LOCAL_OVERLAY = join(INFRA, "environments/local/environment.yaml");
const VPS_OVERLAY = join(INFRA, "environments/vps/environment.yaml");
const CATALOG = join(INFRA, "catalog/flags.yaml");

function ledgerCopyBlocks(tasks: string): string[] {
  return tasks
    .split("\n- name: ")
    .filter((block) => /ledger copy/.test(block.split("\n")[0] ?? ""));
}

function copyTasks(tasks: string, prefix: string): string[] {
  return ledgerCopyBlocks(tasks).filter((block) => block.startsWith(prefix));
}

describe("the agents role installs the stage-ledger copy timer only while its local flag is on", () => {
  it("installs the service and timer units, then enables the timer, each only while the flag is on", () => {
    const tasks = read("tasks/main.yaml");
    const installs = copyTasks(tasks, "Install the stage ledger copy");
    const runs = copyTasks(tasks, "Run the stage ledger copy");

    expect(installs).toHaveLength(2);
    expect(runs).toHaveLength(1);
    for (const block of installs) {
      expect(block).toMatch(/^ {2}when: agents_ledger_copy_enabled$/m);
    }
    for (const block of runs) {
      expect(block).toMatch(
        /^ {2}when: agents_ledger_copy_enabled and not \(ansible_check_mode and agents_ledger_copy_timer_install\.changed\)$/m,
      );
    }
    expect(tasks).toMatch(
      /dest: \/etc\/systemd\/system\/kore-ledger-copy\.service\n {4}owner: root/,
    );
    expect(tasks).toMatch(
      /dest: \/etc\/systemd\/system\/kore-ledger-copy\.timer\n {4}owner: root/,
    );
    expect(tasks).toMatch(
      /name: kore-ledger-copy\.timer\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started\n {2}when: agents_ledger_copy_enabled/,
    );
  });

  it("stops, disables and removes the timer and its units once the flag is off", () => {
    const tasks = read("tasks/main.yaml");
    const stop = ledgerCopyBlocks(tasks).find((block) =>
      /Stop and disable/.test(block),
    );

    expect(stop).toMatch(
      /name: kore-ledger-copy\.timer\n {4}enabled: false\n {4}state: stopped/,
    );
    expect(stop).toMatch(
      /when: not agents_ledger_copy_enabled and agents_ledger_copy_timer\.stat\.exists/,
    );
    expect(tasks).toMatch(
      /- \/etc\/systemd\/system\/kore-ledger-copy\.timer\n {4}- \/etc\/systemd\/system\/kore-ledger-copy\.service/,
    );
    expect(tasks).toMatch(
      /path: \/etc\/systemd\/system\/kore-ledger-copy\.timer\n {2}register: agents_ledger_copy_timer/,
    );
  });

  it("reads the flag from the local overlay, off when that overlay does not set it", () => {
    expect(read("defaults/main.yaml")).toMatch(
      /^agents_ledger_copy_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['kore-ledger-copy-timer'\] \| default\(false\) \}\}"$/m,
    );
  });

  it("stays off on the agent runner, since its inventory sets agents_loop_host to false", () => {
    const inventory = readFileSync(
      join(INFRA, "hosts/vps/inventory.yaml"),
      "utf8",
    );
    const runner = inventory
      .split("    kore-agent-runner:\n")[1]
      ?.split(/\n {4}\S/)[0];

    expect(runner).toBeDefined();
    expect(runner).toMatch(/^ {6}agents_loop_host: false$/m);
  });

  it("turns the flag on in local only, so the local overlay governs kore-agents and no other host", () => {
    const local = readFileSync(LOCAL_OVERLAY, "utf8");
    const vps = readFileSync(VPS_OVERLAY, "utf8");
    const catalog = readFileSync(CATALOG, "utf8");

    expect(local).toMatch(/"kore-ledger-copy-timer": true/);
    expect(vps).not.toMatch(/kore-ledger-copy-timer/);
    expect(catalog).toMatch(
      /"name": "kore-ledger-copy-timer",\n\s+"kind": "harness",\n\s+"applies": \["local"\]/,
    );
  });
});

describe("the timer fires daily and the service runs harness ledger copy once, as the agent", () => {
  it("fires once a day, catches up after downtime, and starts the service", () => {
    const timer = read(TIMER);

    expect(timer).toMatch(/^OnCalendar=daily$/m);
    expect(timer).toMatch(/^Persistent=true$/m);
    expect(timer).toMatch(/^Unit=kore-ledger-copy\.service$/m);
    expect(timer).toMatch(/^WantedBy=timers\.target$/m);
  });

  it("runs harness ledger copy as the agent, from the agent's checkout", () => {
    const unit = read(SERVICE);

    expect(unit).toMatch(/^Type=oneshot$/m);
    expect(unit).toMatch(/^User=\{\{ agents_user \}\}$/m);
    expect(unit).toMatch(
      /^WorkingDirectory=\/home\/\{\{ agents_user \}\}\/development\/corekraft\/kore$/m,
    );
    expect(unit).toMatch(
      /^ExecStart=\/usr\/bin\/env node skills\/bin\/harness\.mjs ledger copy$/m,
    );
  });

  it("waits for the network, since the copy writes to a target, and does not wait on the delivery loop", () => {
    const unit = read(SERVICE);

    expect(unit).toMatch(/^Wants=network-online\.target$/m);
    expect(unit).toMatch(/^After=network-online\.target$/m);
    expect(unit).not.toMatch(/kore-delivery/);
  });
});
