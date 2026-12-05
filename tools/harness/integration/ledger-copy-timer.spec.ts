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

function ledgerCopyBlocks(tasks: string): string[] {
  return tasks
    .split("\n- name: ")
    .filter((block) => /ledger copy/.test(block.split("\n")[0] ?? ""));
}

describe("the agents role installs the stage-ledger copy timer unconditionally, like the decision and triage timers (ADR 0156, #3190)", () => {
  it("installs the service and timer units, then enables the timer with no flag guard", () => {
    const tasks = read("tasks/main.yaml");
    const blocks = ledgerCopyBlocks(tasks);

    expect(blocks).toHaveLength(3);
    for (const block of blocks) {
      expect(block).not.toMatch(/^ {2}when:/m);
    }
    expect(tasks).toMatch(
      /dest: \/etc\/systemd\/system\/kore-ledger-copy\.service\n {4}owner: root/,
    );
    expect(tasks).toMatch(
      /dest: \/etc\/systemd\/system\/kore-ledger-copy\.timer\n {4}owner: root/,
    );
    expect(tasks).toMatch(
      /name: kore-ledger-copy\.timer\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started/,
    );
  });

  it("adds no install flag to the role's defaults, so nothing can turn the timer off", () => {
    expect(read("defaults/main.yaml")).not.toMatch(/ledger/i);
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
