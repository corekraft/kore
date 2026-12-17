import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const run = promisify(execFile);

const SERVICE = `${role}/templates/kore-cockpit-publish.service.j2`;
const TIMER = `${role}/files/kore-cockpit-publish.timer`;
const DISPATCH =
  "gh workflow run cockpit-publish.yml --ref main -R corekraft/kore";

function publishBlocks(tasks: string): string[] {
  return tasks
    .split("\n- name: ")
    .filter((block) => /cockpit publish/.test(block.split("\n")[0] ?? ""));
}

function execStart(unit: string): string {
  const line = /^ExecStart=\/bin\/sh -c '(.*)'$/m.exec(unit)?.[1];
  assert.ok(
    line,
    "the service runs the dispatch through a one-line shell guard",
  );
  return line;
}

async function dispatch(
  ghExit: number,
): Promise<{ code: number; calls: string[]; stderr: string }> {
  const dir = await mkdtemp(join(tmpdir(), "kore-cockpit-publish-"));
  const bin = join(dir, "bin");
  const log = join(dir, "calls.txt");
  await mkdir(bin);
  await writeFile(
    join(bin, "gh"),
    `#!/bin/sh\necho "$*" >> ${log}\nexit ${ghExit}\n`,
  );
  await chmod(join(bin, "gh"), 0o755);
  const command = execStart(await readRoot(SERVICE));
  try {
    const result = await run("/bin/sh", ["-c", command], {
      env: { PATH: `${bin}:/usr/bin:/bin` },
    });
    return { code: 0, calls: await calls(log), stderr: result.stderr };
  } catch (error) {
    const failed = error as { code?: number; stderr?: string };
    if (typeof failed.code !== "number") {
      throw error;
    }
    return {
      code: failed.code,
      calls: await calls(log),
      stderr: failed.stderr ?? "",
    };
  }
}

async function calls(log: string): Promise<string[]> {
  return (await readFile(log, "utf8").catch(() => ""))
    .split("\n")
    .filter((line) => line.length > 0);
}

test("the role installs the cockpit publish units and runs the timer only while its flag is on", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const blocks = publishBlocks(tasks);

  assert.ok(blocks.length >= 6, "the role has the cockpit publish tasks");
  for (const block of blocks) {
    assert.match(block, /^ {2}when: (not )?agents_cockpit_publish_enabled\b/m);
  }
  assert.match(
    tasks,
    /dest: \/etc\/systemd\/system\/kore-cockpit-publish\.service\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /dest: \/etc\/systemd\/system\/kore-cockpit-publish\.timer\n {4}owner: root/,
  );
  assert.match(
    tasks,
    /name: kore-cockpit-publish\.timer\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started/,
  );
});

test("with the flag off, the role stops, disables and removes the cockpit publish units only if they exist", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const off = publishBlocks(tasks).filter((block) =>
    /^ {2}when: not agents_cockpit_publish_enabled\b/m.test(block),
  );

  assert.ok(off.length >= 2, "the off branch stops and removes the units");
  assert.ok(
    off.some((block) => /enabled: false\n {4}state: stopped/.test(block)),
    "the off branch stops and disables the timer",
  );
  assert.ok(
    off.some((block) =>
      /^ {2}when: not agents_cockpit_publish_enabled and agents_cockpit_publish_timer\.stat\.exists$/m.test(
        block,
      ),
    ),
    "the stop is guarded on the unit existing",
  );
  assert.ok(
    off.some(
      (block) =>
        /state: absent/.test(block) &&
        /kore-cockpit-publish\.timer/.test(block) &&
        /kore-cockpit-publish\.service/.test(block),
    ),
    "the off branch removes both units",
  );
});

test("the timer fires every ten minutes after boot and after each run, and starts the service", async () => {
  const timer = await readRoot(TIMER);

  assert.match(timer, /^OnUnitActiveSec=10min$/m);
  assert.match(timer, /^OnBootSec=\d+min$/m);
  assert.match(timer, /^Unit=kore-cockpit-publish\.service$/m);
  assert.match(timer, /^WantedBy=timers\.target$/m);
  assert.doesNotMatch(timer, /OnCalendar/);
});

test("the service holds the exact dispatch command, as the agent, from the agent's checkout", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(unit, /^Type=oneshot$/m);
  assert.match(unit, /^User=\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^WorkingDirectory=\/home\/\{\{ agents_user \}\}\/development\/corekraft\/kore$/m,
  );
  assert.ok(
    execStart(unit).includes(DISPATCH),
    "the service runs the dispatch command",
  );
  assert.match(unit, /^Environment=HOME=\/home\/\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^Environment=PATH=\/home\/\{\{ agents_user \}\}\/\.local\/bin:\/home\/\{\{ agents_user \}\}\/\.local\/share\/mise\/shims:/m,
  );
});

test("each timer turn dispatches the workflow once", async () => {
  const result = await dispatch(0);

  assert.equal(result.code, 0);
  assert.deepEqual(result.calls, [
    "workflow run cockpit-publish.yml --ref main -R corekraft/kore",
  ]);
  assert.equal(result.stderr, "");
});

test("a refused dispatch writes one line to the log and still exits 0, so the loop is not stopped", async () => {
  const result = await dispatch(1);

  assert.equal(result.code, 0);
  assert.equal(result.calls.length, 1);
  assert.match(
    result.stderr,
    /^kore-cockpit-publish: the dispatch was refused/,
  );
  assert.equal(result.stderr.trim().split("\n").length, 1);
});

test("the flag is declared off in the local overlay, and the role reads it from there", async () => {
  const catalog = await readRoot("infra/catalog/flags.yaml");
  const overlay = await readRoot("infra/environments/local/environment.yaml");
  const defaults = await readRoot(`${role}/defaults/main.yaml`);

  assert.match(
    catalog,
    /\{\s*"name": "kore-cockpit-publish-timer",\s*"kind": "harness",\s*"applies": \["local"\]\s*\}/,
  );
  assert.match(overlay, /"kore-cockpit-publish-timer": false,/);
  assert.match(
    defaults,
    /agents_cockpit_publish_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['kore-cockpit-publish-timer'\] \| default\(false\) \}\}"/,
  );
});
