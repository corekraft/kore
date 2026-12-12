import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const run = promisify(execFile);

const SERVICE = `${role}/templates/kore-scorecard.service.j2`;
const TIMER = `${role}/files/kore-scorecard.timer`;

function scorecardBlocks(tasks: string): string[] {
  return tasks
    .split("\n- name: ")
    .filter((block) => /scorecard/.test(block.split("\n")[0] ?? ""));
}

function execCondition(unit: string): string {
  const line = /^ExecCondition=\/bin\/sh -c '(.*)'$/m.exec(unit)?.[1];
  assert.ok(line, "the service carries an ExecCondition guard");
  return line.replaceAll("%%", "%");
}

async function guardExit(today: string): Promise<number> {
  const dir = await mkdtemp(join(tmpdir(), "kore-scorecard-"));
  const bin = join(dir, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "date"), `#!/bin/sh\necho ${today}\n`);
  await chmod(join(bin, "date"), 0o755);
  try {
    await run("/bin/sh", ["-c", execCondition(await readRoot(SERVICE))], {
      env: { PATH: `${bin}:/usr/bin:/bin` },
    });
    return 0;
  } catch (error) {
    return exitCode(error);
  }
}

function exitCode(error: unknown): number {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "number"
  ) {
    return error.code;
  }
  throw error;
}

test("the role installs the scorecard units and runs the timer only while its flag is on", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const blocks = scorecardBlocks(tasks);

  assert.ok(blocks.length >= 6, "the role has the scorecard tasks");
  for (const block of blocks) {
    assert.match(block, /^ {2}when: (not )?agents_scorecard_enabled\b/m);
  }
  assert.match(
    tasks,
    /dest: \/etc\/systemd\/system\/kore-scorecard\.service\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /dest: \/etc\/systemd\/system\/kore-scorecard\.timer\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /name: kore-scorecard\.timer\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started/,
  );
  const starts = scorecardBlocks(tasks).filter((candidate) =>
    /^(Install the scorecard|Run the scorecard timer)/.test(candidate),
  );
  assert.equal(starts.length, 3);
  for (const start of starts) {
    assert.match(start, /^ {2}when: agents_scorecard_enabled( and |$)/m);
  }
});

test("with the flag off, the role stops, disables and removes the scorecard units only if they exist", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const off = scorecardBlocks(tasks).filter((block) =>
    /^ {2}when: not agents_scorecard_enabled\b/m.test(block),
  );

  assert.ok(off.length >= 2, "the off branch stops and removes the units");
  assert.ok(
    off.some((block) => /enabled: false\n {4}state: stopped/.test(block)),
    "the off branch stops and disables the timer",
  );
  assert.ok(
    off.some((block) =>
      /^ {2}when: not agents_scorecard_enabled and agents_scorecard_timer\.stat\.exists$/m.test(
        block,
      ),
    ),
    "the stop is guarded on the unit existing",
  );
  assert.ok(
    off.some(
      (block) =>
        /state: absent/.test(block) &&
        /kore-scorecard\.timer/.test(block) &&
        /kore-scorecard\.service/.test(block),
    ),
    "the off branch removes both units",
  );
});

test("the timer fires on Saturdays at 09:00, catches up after downtime, and starts the service", async () => {
  const timer = await readRoot(TIMER);

  assert.match(timer, /^OnCalendar=Sat \*-\*-\* 09:00:00$/m);
  assert.match(timer, /^Persistent=true$/m);
  assert.match(timer, /^Unit=kore-scorecard\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
});

test("the service runs flow scorecard once per start, as the agent, from the agent's checkout", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(unit, /^Type=oneshot$/m);
  assert.match(unit, /^User=\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^WorkingDirectory=\/home\/\{\{ agents_user \}\}\/development\/corekraft\/kore$/m,
  );
  assert.match(
    unit,
    /^ExecStart=\/usr\/bin\/env node skills\/bin\/harness\.mjs flow scorecard$/m,
  );
  assert.match(unit, /^Environment=HOME=\/home\/\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^Environment=PATH=\/home\/\{\{ agents_user \}\}\/\.local\/bin:\/home\/\{\{ agents_user \}\}\/\.local\/share\/mise\/shims:/m,
  );
});

test("the service names the scorecard as its sender, so its writes are not signed as the main session", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(unit, /^Environment=KORE_ROLE=scorecard$/m);
  assert.match(unit, /^Environment=KORE_AGENT=kore-scorecard$/m);
});

test("the service does not depend on the delivery parent, since the scorecard spawns no session", async () => {
  const unit = await readRoot(SERVICE);

  assert.doesNotMatch(unit, /kore-delivery/);
});

test("no run can start before 2026-12-12: the guard skips each earlier day and lets 2026-12-12 through", async () => {
  assert.equal(await guardExit("20261130"), 1);
  assert.equal(await guardExit("20261211"), 1);
  assert.equal(await guardExit("20261212"), 0);
  assert.equal(await guardExit("20270101"), 0);
});

test("the flag is declared off in the local overlay, and the role reads it from there", async () => {
  const catalog = await readRoot("infra/catalog/flags.yaml");
  const overlay = await readRoot("infra/environments/local/environment.yaml");
  const defaults = await readRoot(`${role}/defaults/main.yaml`);

  assert.match(
    catalog,
    /\{\s*"name": "kore-scorecard-timer",\s*"kind": "harness",\s*"applies": \["local"\]\s*\}/,
  );
  assert.match(overlay, /"kore-scorecard-timer": false,/);
  assert.match(
    defaults,
    /agents_scorecard_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['kore-scorecard-timer'\] \| default\(false\) \}\}"/,
  );
});
