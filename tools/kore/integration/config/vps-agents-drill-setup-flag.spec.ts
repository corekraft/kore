import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const SETUP_GATE = `"{{ agents_loop_host and agents_local_environment.features['drill-setup'] | default(false) }}"`;
const RUN_GATE = `"{{ agents_loop_host and agents_database_backups_enabled }}"`;
const BACKUPS_READ = `"{{ agents_local_environment.features['database-backups'] | default(false) }}"`;

async function gateLines(): Promise<{
  setup: string | undefined;
  run: string | undefined;
  backups: string | undefined;
}> {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  return {
    setup: defaults.match(/^agents_drill_setup_enabled: (.*)$/m)?.[1],
    run: defaults.match(/^agents_weekly_drill_enabled: (.*)$/m)?.[1],
    backups: defaults.match(/^agents_database_backups_enabled: (.*)$/m)?.[1],
  };
}

test("with drill-setup off, the setup gate is the drill-setup flag alone on the loop host, so no setup task runs", async () => {
  const gates = await gateLines();

  assert.equal(gates.setup, SETUP_GATE);
  assert.doesNotMatch(
    gates.setup ?? "",
    /database-backups|agents_database_backups_enabled/,
  );
});

test("with drill-setup on and database-backups off, the setup runs and no timer exists", async () => {
  const gates = await gateLines();

  assert.equal(
    gates.setup,
    SETUP_GATE,
    "the setup gate is on when the flag is on",
  );
  assert.equal(
    gates.backups,
    BACKUPS_READ,
    "the run gate reads database-backups through one variable",
  );
  assert.equal(
    gates.run,
    RUN_GATE,
    "the run gate is off while database-backups is off",
  );
  assert.doesNotMatch(
    gates.run ?? "",
    /drill-setup/,
    "the run gate waits on database-backups, not on the setup flag",
  );
});

test("with drill-setup on and database-backups on, the setup and the timer both exist", async () => {
  const gates = await gateLines();
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.equal(gates.setup, SETUP_GATE);
  assert.equal(gates.run, RUN_GATE);
  assert.match(
    tasks,
    /name: kore-weekly-drill\.timer\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started/,
  );
});

test("drill-setup is a feature flag that applies to local and vps, and is on in local (owner-main order on ticket 6456) and off in vps", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, "drill-setup");

  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps"]);
  const expected = { local: true, vps: false };
  for (const [name, value] of Object.entries(expected)) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.["drill-setup"], value, name);
  }
});
