import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const SERVICE = `${role}/templates/kore-weekly-drill.service.j2`;
const TIMER = `${role}/files/kore-weekly-drill.timer`;
const WRAPPER = `${role}/files/kore-weekly-drill.sh`;

function weeklyDrillBlocks(tasks: string): string[] {
  return tasks
    .split("\n- name: ")
    .filter((block) => /weekly drill/.test(block.split("\n")[0] ?? ""));
}

test("the flag is declared as database-backups and is off by default", async () => {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  const overlay = await readRoot("infra/environments/local/environment.yaml");

  assert.match(
    defaults,
    /^agents_database_backups_enabled: "\{\{ agents_local_environment\.features\['database-backups'\] \| default\(false\) \}\}"$/m,
  );
  assert.match(
    defaults,
    /^agents_weekly_drill_enabled: "\{\{ agents_loop_host and agents_database_backups_enabled \}\}"$/m,
  );
  assert.match(overlay, /"database-backups": false,/);
});

test("the role installs the weekly drill units only while its flag is on", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const blocks = weeklyDrillBlocks(tasks);

  assert.ok(blocks.length >= 6, "the role has the weekly drill tasks");
  for (const block of blocks) {
    assert.match(block, /^ {2}when: (not )?agents_weekly_drill_enabled\b/m);
  }
  assert.match(
    tasks,
    /dest: \/etc\/systemd\/system\/kore-weekly-drill\.service\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /dest: \/etc\/systemd\/system\/kore-weekly-drill\.timer\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /dest: \/usr\/local\/libexec\/kore-weekly-drill\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /name: kore-weekly-drill\.timer\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started/,
  );
});

test("with the flag off, the role stops, disables and removes the weekly drill units only if they exist", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const off = weeklyDrillBlocks(tasks).filter((block) =>
    /^ {2}when: not agents_weekly_drill_enabled\b/m.test(block),
  );

  assert.ok(off.length >= 2, "the off branch stops and removes the units");
  assert.ok(
    off.some((block) => /enabled: false\n {4}state: stopped/.test(block)),
    "the off branch stops and disables the timer",
  );
  assert.ok(
    off.some((block) =>
      /^ {2}when: not agents_weekly_drill_enabled and agents_weekly_drill_timer\.stat\.exists$/m.test(
        block,
      ),
    ),
    "the stop is guarded on the timer unit existing",
  );
  assert.ok(
    off.some(
      (block) =>
        /state: absent/.test(block) &&
        /^ {4}- \/etc\/systemd\/system\/kore-weekly-drill\.timer$/m.test(
          block,
        ) &&
        /^ {4}- \/etc\/systemd\/system\/kore-weekly-drill\.service$/m.test(
          block,
        ),
    ),
    "the off branch removes the timer and the service",
  );
});

test("the off-state cleanup removes the timer, the service and the wrapper, never the drill account, its identity or its tools", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const cleanup = tasks
    .split(/^- name: /m)
    .find((block) =>
      block.startsWith(
        "Remove the weekly drill timer, service and wrapper once their flag is off",
      ),
    );

  assert.ok(cleanup, "the role has the off-state cleanup");
  assert.deepEqual(
    [...cleanup.matchAll(/^ {4}- (\S+)$/gm)].map((match) => match[1]),
    [
      "/etc/systemd/system/kore-weekly-drill.timer",
      "/etc/systemd/system/kore-weekly-drill.service",
      "/usr/local/libexec/kore-weekly-drill",
    ],
  );
  assert.doesNotMatch(
    cleanup,
    /agents_drill_user|identity|kore-drill"|libexec\/kore-drill/,
  );
});

test("the timer, the service and the wrapper stay behind the weekly flag, and the setup tasks stay behind the setup gate", async () => {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const setup = tasks
    .split(/^- name: /m)
    .filter((block) => /^ {2}tags: \[kore-drill-identity\]$/m.test(block));

  assert.match(
    defaults,
    /^agents_drill_setup_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['drill-setup'\] \| default\(false\) \}\}"$/m,
    "the setup gate reads the drill-setup flag on the loop host",
  );
  assert.ok(setup.length > 0, "the setup tasks exist");
  for (const block of setup) {
    assert.doesNotMatch(block, /agents_weekly_drill_enabled/);
  }
  for (const name of [
    "Install the weekly drill wrapper",
    "Install the weekly drill service unit",
    "Install the weekly drill timer unit",
    "Run the weekly drill timer on Sundays at 05:00 UTC",
  ]) {
    const block = tasks
      .split(/^- name: /m)
      .find((candidate) => candidate.startsWith(name));
    assert.ok(block, `the role has the task "${name}"`);
    assert.match(block, /^ {2}when: agents_weekly_drill_enabled\b/m);
  }
});

test("no run part reads the setup gate, so the setup stays on while the timer, the service and the wrapper stay off", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const runParts = weeklyDrillBlocks(tasks);

  assert.ok(runParts.length >= 6, "the role has the weekly drill run parts");
  for (const block of runParts) {
    assert.doesNotMatch(
      block,
      /agents_drill_setup_enabled/,
      `the run part "${block.split("\n")[0]}" waits on the weekly flag alone`,
    );
  }
});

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

test("drill-setup is a feature flag that applies to local and vps, and is off in both overlays", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, "drill-setup");

  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps"]);
  for (const name of ["local", "vps"]) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.["drill-setup"], false, name);
  }
});

test("the timer fires on Sundays at 05:00 UTC, catches up after downtime, and starts the service", async () => {
  const timer = await readRoot(TIMER);

  assert.match(timer, /^OnCalendar=Sun \*-\*-\* 05:00:00 UTC$/m);
  assert.match(timer, /^Persistent=true$/m);
  assert.match(timer, /^Unit=kore-weekly-drill\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
});

test("the service runs the whole drill step as the drill account from the agent's checkout", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(unit, /^Type=oneshot$/m);
  assert.match(unit, /^User=\{\{ agents_drill_user \}\}$/m);
  assert.match(unit, /^WorkingDirectory=\/usr\/local\/libexec\/kore-drill$/m);
  assert.doesNotMatch(
    unit,
    /npm --prefix tools\/kore run build/,
    "the unit builds nothing: the agent account builds in its own step",
  );
  assert.match(
    unit,
    /^ExecStart=\/usr\/local\/libexec\/kore-weekly-drill drill$/m,
  );
});

test("the recipient step runs as the drill account, so it needs no root step and no runuser", async () => {
  const unit = await readRoot(SERVICE);
  const wrapper = await readRoot(WRAPPER);

  assert.match(
    unit,
    /^ExecStartPre=\/usr\/local\/libexec\/kore-weekly-drill recipient \{\{ agents_drill_identity_path \}\}$/m,
  );
  assert.doesNotMatch(unit, /ExecStartPre=\+/, "no step runs as root");
  assert.doesNotMatch(wrapper, /runuser/, "the wrapper switches no account");
  assert.match(unit, /^RuntimeDirectory=kore-weekly-drill$/m);
});

test("the service loads the S3 read file as a systemd credential and passes the credential and identity paths to the drill", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(
    unit,
    /^LoadCredential=kore-drill-s3-env:\{\{ agents_drill_s3_read_file \}\}$/m,
    "systemd copies the root-only file into the credentials directory, so the drill account reads it without a change to its owner or mode",
  );
  assert.match(
    unit,
    /^Environment=KORE_DRILL_S3_ENV_PATH=%d\/kore-drill-s3-env$/m,
  );
  assert.match(
    unit,
    /^Environment=KORE_DRILL_IDENTITY_PATH=\{\{ agents_drill_identity_path \}\}$/m,
  );
});

test("the role refuses to install the weekly drill until the S3 read file path is set, and names the variable", async () => {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.match(defaults, /^agents_drill_s3_read_file: ""$/m);
  assert.match(
    tasks,
    /that:\n {6}- agents_drill_s3_read_file \| length > 0\n {4}fail_msg: .*agents_drill_s3_read_file/,
  );
});

test("the wrapper runs the built backup entry for the canary, derives the recipient from the age tool on its path, and never prints a key", async () => {
  const wrapper = await readRoot(WRAPPER);

  assert.match(
    wrapper,
    /keygen=\$\(command -v age-keygen/,
    "the recipient step finds age-keygen on the service PATH",
  );
  assert.match(
    wrapper,
    /"\$keygen" -y "\$identity" > "\$RUNTIME_DIRECTORY\/recipient"/,
    "the recipient is derived by the account the service runs as",
  );
  assert.match(
    wrapper,
    /node tools\/kore\/dist\/src\/cluster\/backup-main\.js/,
  );
  assert.match(wrapper, /--mode weekly-restore-drill/);
  assert.match(wrapper, /--namespace backup-canary/);
  assert.match(wrapper, /--cluster canary-db/);
  assert.match(wrapper, /--database canary/);
  assert.match(
    wrapper,
    /KORE_DRILL_ENVIRONMENT:-vps/,
    "the environment defaults to vps and can be changed by a variable",
  );
  assert.doesNotMatch(wrapper, /AGE-SECRET-KEY|cat "?\$2"?/);
});

test("the units carry names and paths only, no key or secret value", async () => {
  const unit = await readRoot(SERVICE);
  const timer = await readRoot(TIMER);
  const wrapper = await readRoot(WRAPPER);

  for (const text of [unit, timer, wrapper]) {
    assert.doesNotMatch(text, /AGE-SECRET-KEY|AKIA[0-9A-Z]{12,}|password=/i);
  }
  assert.doesNotMatch(
    unit,
    /EnvironmentFile/,
    "the unit reads no environment file: the S3 read file reaches the drill only through LoadCredential",
  );
});
