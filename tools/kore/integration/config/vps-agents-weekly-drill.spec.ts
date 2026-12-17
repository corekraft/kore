import assert from "node:assert/strict";
import { test } from "vitest";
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
    /^agents_weekly_drill_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['database-backups'\] \| default\(false\) \}\}"$/m,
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
        /kore-weekly-drill\.timer/.test(block) &&
        /kore-weekly-drill\.service/.test(block) &&
        /kore-weekly-drill\.sh|kore-weekly-drill"/.test(block),
    ),
    "the off branch removes the units and the wrapper",
  );
});

test("the timer fires on Sundays at 05:00 UTC, catches up after downtime, and starts the service", async () => {
  const timer = await readRoot(TIMER);

  assert.match(timer, /^OnCalendar=Sun \*-\*-\* 05:00:00 UTC$/m);
  assert.match(timer, /^Persistent=true$/m);
  assert.match(timer, /^Unit=kore-weekly-drill\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
});

test("the service runs the drill mode as the agent account from the agent's checkout", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(unit, /^Type=oneshot$/m);
  assert.match(unit, /^User=\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^WorkingDirectory=\/home\/\{\{ agents_user \}\}\/development\/corekraft\/kore$/m,
  );
  assert.match(
    unit,
    /^ExecStartPre=\/usr\/bin\/env npm --prefix tools\/kore run build$/m,
  );
  assert.match(
    unit,
    /^ExecStart=\/usr\/local\/libexec\/kore-weekly-drill drill$/m,
  );
});

test("the service reads the drill identity path through a root step that derives only the public recipient", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(
    unit,
    /^ExecStartPre=\+\/usr\/local\/libexec\/kore-weekly-drill recipient \{\{ agents_drill_user \}\} \{\{ agents_drill_identity_path \}\} \{\{ agents_user \}\}$/m,
  );
  assert.match(unit, /^RuntimeDirectory=kore-weekly-drill$/m);
});

test("the wrapper runs the built backup entry for the canary, derives the recipient as the drill user, and never prints a key", async () => {
  const wrapper = await readRoot(WRAPPER);

  assert.match(
    wrapper,
    /runuser -u "\$drill_user" -- "\$keygen" -y "\$identity"/,
    "the recipient is derived as the drill account, not as the agent",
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
  assert.match(
    unit,
    /^EnvironmentFile=-\/home\/\{\{ agents_user \}\}\/\.config\/kore\/backup\.env$/m,
    "backup credentials come from an optional environment file named by path",
  );
});
