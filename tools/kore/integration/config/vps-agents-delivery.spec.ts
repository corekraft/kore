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

const HC_STUB = [
  "#!/usr/bin/env bash",
  'printf \'%s|%s\\n\' "${HC_TERMINAL_ID-unset}" "$*" >> "$KORE_STUB_LOG"',
  'if [ "$1" = ls ]; then',
  '  if [ -e "$KORE_STUB_FAIL_LS" ]; then',
  '    rm -f "$KORE_STUB_FAIL_LS"',
  '    echo "hc: the core is not reachable" >&2',
  "    exit 1",
  "  fi",
  "  printf '%s' \"$KORE_STUB_LISTING\"",
  "fi",
  "",
].join("\n");

const SLEEP_STUB = [
  "#!/usr/bin/env bash",
  'printf \'sleep|%s\\n\' "$*" >> "$KORE_STUB_LOG"',
  'if [ "$(grep -c \'^sleep|\' "$KORE_STUB_LOG")" -ge 2 ]; then kill -TERM "$PPID"; fi',
  "",
].join("\n");

const NOTIFY_STUB = [
  "#!/usr/bin/env bash",
  'printf \'notify|%s\\n\' "$*" >> "$KORE_STUB_LOG"',
  "",
].join("\n");

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

interface Sandbox {
  readonly script: string;
  readonly repo: string;
  readonly log: string;
  readonly env: Readonly<Record<string, string>>;
}

async function sandbox(
  listing: string,
  options: {
    cloned?: boolean;
    failFirstLs?: boolean;
    env?: Readonly<Record<string, string>>;
  } = {},
): Promise<Sandbox> {
  const root = await findRoot();
  const dir = await mkdtemp(join(tmpdir(), "kore-delivery-"));
  const home = join(dir, "home");
  const bin = join(dir, "bin");
  const log = join(dir, "hc.log");
  const failLs = join(dir, "fail-ls");
  const repo = join(home, "development", "corekraft", "kore");
  await mkdir(bin, { recursive: true });
  if (options.cloned ?? true) {
    await mkdir(repo, { recursive: true });
  } else {
    await mkdir(home, { recursive: true });
  }
  for (const [name, body] of [
    ["hc", HC_STUB],
    ["sleep", SLEEP_STUB],
    ["systemd-notify", NOTIFY_STUB],
  ] as const) {
    await writeFile(join(bin, name), body);
    await chmod(join(bin, name), 0o755);
  }
  if (options.failFirstLs ?? false) {
    await writeFile(failLs, "");
  }
  return {
    script: join(root, role, "files", "kore-delivery"),
    repo,
    log,
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      HOME: home,
      KORE_STUB_LOG: log,
      KORE_STUB_LISTING: listing,
      KORE_STUB_FAIL_LS: failLs,
      ...options.env,
    },
  };
}

interface Outcome {
  readonly code: number | null;
  readonly stderr: string;
  readonly calls: readonly string[];
}

interface Failure {
  readonly code?: number | null;
  readonly signal?: string | null;
  readonly stderr: string;
}

function isFailure(error: unknown): error is Failure {
  return (
    typeof error === "object" &&
    error !== null &&
    "stderr" in error &&
    typeof error.stderr === "string"
  );
}

async function calls(log: string): Promise<string[]> {
  return readFile(log, "utf8").then(
    (text) => text.split("\n").filter((line) => line !== ""),
    () => [],
  );
}

async function runDelivery(
  listing: string,
  options: { cloned?: boolean; env?: Readonly<Record<string, string>> } = {},
): Promise<Outcome> {
  const box = await sandbox(listing, options);
  try {
    await run("bash", [box.script], { env: box.env });
    return { code: 0, stderr: "", calls: await calls(box.log) };
  } catch (error) {
    if (!isFailure(error)) {
      throw error;
    }
    return {
      code: error.code ?? null,
      stderr: error.stderr,
      calls: await calls(box.log),
    };
  }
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

test("the converge start checks for the clone first and fails with the clone message, not a timeout", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  const check = tasks.indexOf(
    'path: "/home/{{ agents_user }}/development/corekraft/kore/.git"',
  );
  const refuse = tasks.indexOf("ansible.builtin.fail:");
  const start = tasks.indexOf("name: kore-delivery.service\n");

  assert.ok(check > 0, "the role stats the repository's .git");
  assert.ok(refuse > check, "it fails after the stat");
  assert.ok(start > refuse, "the start runs after the refusal");
  assert.match(
    tasks,
    /msg: "The repository is not cloned at .*Clone corekraft\/kore there and rerun the agents role\."\n {2}when: not agents_repo\.stat\.exists/,
  );
});

test("the delivery unit reports ready only once its terminal exists, and keeps its core in a unit that stays up", async () => {
  const unit = await readRoot(`${role}/templates/kore-delivery.service.j2`);

  assert.match(unit, /^Type=notify$/m);
  assert.match(unit, /^NotifyAccess=all$/m);
  assert.match(unit, /^TimeoutStartSec=\d+$/m);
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

test("the script never starts a terminal with --no-parent, --outlive-parent or --keep", async () => {
  const script = await readRoot(`${role}/files/kore-delivery`);

  assert.doesNotMatch(script, /--no-parent|--outlive-parent|--keep/);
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
  const outcome = await runDelivery(NONE_LIVE, {
    env: { HC_TERMINAL_ID: "t9" },
  });

  assert.equal(outcome.code, 0);
  assert.equal(outcome.calls.length, 2);
  assert.match(
    outcome.calls[1] ?? "",
    /^unset\|run --bg --name kore-delivery --label kore-delivery=1 --cwd \S+\/development\/corekraft\/kore bash$/,
  );
});

test("refuses with the clone step, and starts nothing, when the repository is not on the host", async () => {
  const outcome = await runDelivery(NONE_LIVE, { cloned: false });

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

test("watch retries a failed ensure, starts the terminal on the next pass, and reports ready only then", async () => {
  const box = await sandbox(NONE_LIVE, { failFirstLs: true });
  const stopped: unknown = await run("bash", [box.script, "watch"], {
    env: box.env,
  }).then(
    () => undefined,
    (error: unknown) => error,
  );
  if (!isFailure(stopped)) {
    throw new Error("watch exited on its own, not by the test's SIGTERM");
  }

  assert.equal(stopped.signal, "SIGTERM");
  assert.match(
    stopped.stderr,
    /could not ensure the delivery terminal; retrying in 60 s/,
  );
  const lines = (await calls(box.log)).map((line) =>
    line.replace(/--cwd \S+/, "--cwd REPO"),
  );
  assert.deepEqual(lines, [
    "unset|ls --label kore-delivery=1 --json",
    "sleep|60",
    "unset|ls --label kore-delivery=1 --json",
    "unset|run --bg --name kore-delivery --label kore-delivery=1 --cwd REPO bash",
    "notify|--ready",
    "sleep|60",
  ]);
});
