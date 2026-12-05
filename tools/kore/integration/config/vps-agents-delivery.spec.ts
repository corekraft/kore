import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const role = "infra/hosts/vps/roles/agents";

const STUB = [
  "#!/usr/bin/env bash",
  'printf \'%s|%s\\n\' "${HC_TERMINAL_ID-unset}" "$*" >> "$KORE_STUB_LOG"',
  'if [ "$1" = ls ]; then printf \'%s\' "$KORE_STUB_LISTING"; fi',
  "",
].join("\n");

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

interface Outcome {
  readonly code: number;
  readonly stderr: string;
  readonly calls: readonly string[];
}

async function runDelivery(
  listing: string,
  env: Readonly<Record<string, string>> = {},
  cloned = true,
): Promise<Outcome> {
  const script = join(await findRoot(), role, "files", "kore-delivery");
  const dir = await mkdtemp(join(tmpdir(), "kore-delivery-"));
  const home = join(dir, "home");
  const bin = join(dir, "bin");
  const log = join(dir, "hc.log");
  await mkdir(home);
  await mkdir(bin);
  if (cloned) {
    await mkdir(join(home, "development", "corekraft", "kore"), {
      recursive: true,
    });
  }
  await writeFile(join(bin, "hc"), STUB);
  await chmod(join(bin, "hc"), 0o755);
  const childEnv = {
    PATH: `${bin}:${process.env["PATH"] ?? ""}`,
    HOME: home,
    KORE_STUB_LOG: log,
    KORE_STUB_LISTING: listing,
    ...env,
  };
  try {
    await run("bash", [script], { env: childEnv });
    return { code: 0, stderr: "", calls: await calls(log) };
  } catch (error) {
    const failed = error as { code: number; stderr: string };
    return {
      code: failed.code,
      stderr: failed.stderr,
      calls: await calls(log),
    };
  }
}

async function calls(log: string): Promise<string[]> {
  return readFile(log, "utf8").then(
    (text) => text.split("\n").filter((line) => line !== ""),
    () => [],
  );
}

const ONE_LIVE = JSON.stringify({
  hidden_finished: 0,
  terminals: [{ address: "t1", state: "live" }],
});
const NONE_LIVE = JSON.stringify({
  hidden_finished: 1,
  terminals: [{ address: "t2", state: "finished" }],
});
const TWO_LIVE = JSON.stringify({
  hidden_finished: 0,
  terminals: [
    { address: "t1", state: "live" },
    { address: "t2", state: "live" },
  ],
});

test("the role installs the delivery script and unit, and starts the unit at converge", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.match(
    tasks,
    /dest: "\/home\/\{\{ agents_user \}\}\/\.local\/bin\/kore-delivery"$/m,
  );
  assert.match(tasks, /dest: \/etc\/systemd\/system\/kore-delivery\.service$/m);
  assert.match(
    tasks,
    /name: kore-delivery\.service\n {4}daemon_reload: true\n {4}enabled: true\n {4}state: started/,
  );
});

test("the delivery unit keeps the terminal and its core in a unit that stays up, so a timer's session outlives the timer run", async () => {
  const unit = await readRoot(`${role}/templates/kore-delivery.service.j2`);

  assert.match(unit, /^Type=simple$/m);
  assert.match(unit, /^User=\{\{ agents_user \}\}$/m);
  assert.match(
    unit,
    /^ExecStart=\/home\/\{\{ agents_user \}\}\/\.local\/bin\/kore-delivery watch$/m,
  );
  assert.match(unit, /^KillMode=process$/m);
  assert.match(unit, /^Restart=on-failure$/m);
  assert.match(unit, /^WantedBy=multi-user\.target$/m);
  assert.doesNotMatch(unit, /^WorkingDirectory=/m);
});

test("the triage and decision timers need the delivery unit, and never start the core inside their own cgroup", async () => {
  for (const name of ["kore-triage", "kore-decision-schedule"]) {
    const unit = await readRoot(`${role}/templates/${name}.service.j2`);

    assert.match(unit, /^Requires=kore-delivery\.service$/m);
    assert.match(
      unit,
      /^After=network-online\.target kore-delivery\.service$/m,
    );
    assert.doesNotMatch(unit, /^ExecStartPre=/m);
  }
});

test("the script never starts a terminal with --no-parent or --outlive-parent, the flags a session must not use", async () => {
  const script = await readRoot(`${role}/files/kore-delivery`);

  assert.doesNotMatch(script, /--no-parent|--outlive-parent/);
  assert.doesNotMatch(script, /--keep/);
});

test("the script's lock never passes to hc, and its wait is bounded with a message", async () => {
  const script = await readRoot(`${role}/files/kore-delivery`);

  assert.match(script, /hc ls .* 9>&-\)/);
  assert.match(script, /hc run .* 9>&-$/m);
  assert.match(script, /flock -w 120 9 \|\| \{/);
});

test("keeps the one live delivery terminal and starts no second", async () => {
  const outcome = await runDelivery(ONE_LIVE);

  assert.equal(outcome.code, 0);
  assert.deepEqual(outcome.calls, ["unset|ls --label kore-delivery=1 --json"]);
});

test("starts a parentless delivery shell labelled kore-delivery=1 when none is live", async () => {
  const outcome = await runDelivery(NONE_LIVE, { HC_TERMINAL_ID: "t9" });

  assert.equal(outcome.code, 0);
  assert.equal(outcome.calls.length, 2);
  assert.match(
    outcome.calls[1] ?? "",
    /^unset\|run --bg --name kore-delivery --label kore-delivery=1 --cwd \S+\/development\/corekraft\/kore bash$/,
  );
});

test("refuses with the clone step, and starts nothing, when the repository is not on the host", async () => {
  const outcome = await runDelivery(NONE_LIVE, {}, false);

  assert.notEqual(outcome.code, 0);
  assert.match(outcome.stderr, /is not cloned.*Clone the repository/);
  assert.equal(outcome.calls.length, 1);
});

test("refuses, naming both terminals, when two are live, and starts none", async () => {
  const outcome = await runDelivery(TWO_LIVE);

  assert.notEqual(outcome.code, 0);
  assert.match(
    outcome.stderr,
    /2 live terminals are labelled kore-delivery=1 \(t1, t2\)/,
  );
  assert.equal(outcome.calls.length, 1);
});
