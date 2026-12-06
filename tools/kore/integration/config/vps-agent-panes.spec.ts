import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const HOST_DIR = "infra/hosts/vps";
const ROLE_DIR = `${HOST_DIR}/roles/agent-panes`;
const TASKS = `${ROLE_DIR}/tasks/main.yaml`;
const WRAPPER = `${ROLE_DIR}/files/kore-agent-panes`;

const run = promisify(execFile);

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

const INCUS_STUB = [
  "#!/usr/bin/env bash",
  "printf 'CALL\\0' >> \"$KORE_STUB_LOG\"",
  'printf \'%s\\0\' "$@" >> "$KORE_STUB_LOG"',
  'if [ "$*" = "exec kore-agents -- true" ]; then',
  '  left="$(cat "$KORE_STUB_PROBE" 2>/dev/null || echo 0)"',
  '  if [ "$left" -gt 0 ]; then',
  '    echo $((left - 1)) > "$KORE_STUB_PROBE"',
  "    exit 1",
  "  fi",
  "fi",
  "",
].join("\n");

const SLEEP_STUB = [
  "#!/usr/bin/env bash",
  "printf 'SLEEP\\0' >> \"$KORE_STUB_LOG\"",
  "",
].join("\n");

interface Sandbox {
  readonly log: string;
  readonly env: Readonly<Record<string, string>>;
}

async function sandbox(probeFailures: number): Promise<Sandbox> {
  const dir = await mkdtemp(join(tmpdir(), "kore-agent-panes-"));
  const bin = join(dir, "bin");
  const log = join(dir, "calls.log");
  const probe = join(dir, "probe");
  await mkdir(bin, { recursive: true });
  for (const [name, body] of [
    ["incus", INCUS_STUB],
    ["sleep", SLEEP_STUB],
  ] as const) {
    await writeFile(join(bin, name), body);
    await chmod(join(bin, name), 0o755);
  }
  await writeFile(probe, String(probeFailures));
  return {
    log,
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      KORE_STUB_LOG: log,
      KORE_STUB_PROBE: probe,
    },
  };
}

interface Outcome {
  readonly code: number;
  readonly stderr: string;
  readonly calls: readonly (readonly string[])[];
}

async function invoke(box: Sandbox, args: readonly string[]): Promise<Outcome> {
  const root = await findRoot();
  let code = 0;
  let stderr = "";
  try {
    await run("bash", [join(root, WRAPPER), ...args], {
      env: { ...process.env, ...box.env },
    });
  } catch (error) {
    const failure = error as { code?: number; stderr?: string };
    code = failure.code ?? 1;
    stderr = failure.stderr ?? "";
  }
  const raw = await readFile(box.log, "utf8").catch(() => "");
  const tokens = raw.split("\0");
  const calls: string[][] = [];
  for (const token of tokens) {
    if (token === "CALL") {
      calls.push([]);
    } else if (token === "SLEEP") {
      calls.push(["SLEEP"]);
    } else if (token !== "" && calls.length > 0) {
      calls[calls.length - 1]?.push(token);
    }
  }
  return { code, stderr, calls };
}

const HARNESS_SCRIPT =
  'cd "$HOME/development/corekraft/kore" && exec node skills/bin/harness.mjs panes "$@"';

test("the host configuration converges kore-vps with the agent-panes role, after incus that runs the agents VM", async () => {
  const site = await readRoot(`${HOST_DIR}/site.yaml`);
  const kvpsPlay = site.split("\n- name: ")[0] ?? "";
  const roles = kvpsPlay
    .split("\n")
    .filter((line) => /^ {4}- /.test(line))
    .map((line) => line.trim().slice(2));
  assert.ok(roles.includes("agent-panes"), "kore-vps applies agent-panes");
  assert.ok(
    roles.indexOf("incus") < roles.indexOf("agent-panes"),
    "agent-panes comes after incus",
  );
});

test("the role installs the wrapper at the path the reboot playbook calls, root-owned and executable", async () => {
  const tasks = await readRoot(TASKS);
  assert.equal(
    tasks,
    [
      "- name: Install the agent pane interface the kernel reboot playbook calls",
      "  ansible.builtin.copy:",
      "    src: kore-agent-panes",
      "    dest: /usr/local/bin/kore-agent-panes",
      "    owner: root",
      "    group: root",
      '    mode: "0755"',
      "",
    ].join("\n"),
  );
});

test("the reboot playbook's default pane command is the path the role installs", async () => {
  const playbook = await readRoot(`${HOST_DIR}/reboot.yaml`);
  assert.match(
    playbook,
    /^ {4}kore_agent_panes_command: \/usr\/local\/bin\/kore-agent-panes$/m,
  );
});

test("stop --yes reaches the harness inside kore-agents as the agent, with the consent passed on unchanged and no guest-agent wait", async () => {
  const box = await sandbox(0);
  const outcome = await invoke(box, ["stop", "--yes"]);
  assert.equal(outcome.code, 0);
  assert.deepEqual(outcome.calls, [
    [
      "exec",
      "kore-agents",
      "--",
      "runuser",
      "-u",
      "agent",
      "--",
      "env",
      "-u",
      "HC_TERMINAL_ID",
      "HOME=/home/agent",
      "PATH=/home/agent/.local/bin:/home/agent/.local/share/mise/shims:/usr/local/bin:/usr/bin:/bin",
      "bash",
      "-c",
      HARNESS_SCRIPT,
      "kore-agent-panes",
      "stop",
      "--yes",
    ],
  ]);
});

test("restart waits for kore-agents to answer incus exec, then restarts the panes once it does", async () => {
  const box = await sandbox(2);
  const outcome = await invoke(box, ["restart"]);
  assert.equal(outcome.code, 0);
  assert.deepEqual(
    outcome.calls.map((call) =>
      call[0] === "SLEEP" ? "SLEEP" : call.slice(-1)[0],
    ),
    ["true", "SLEEP", "true", "SLEEP", "true", "restart"],
  );
});

test("restart names kore-agents and the incus command to read when the guest never answers, and starts no pane", async () => {
  const box = await sandbox(1000);
  const outcome = await invoke(box, ["restart"]);
  assert.notEqual(outcome.code, 0);
  assert.match(outcome.stderr, /kore-agents/);
  assert.match(outcome.stderr, /incus info kore-agents/);
  const restarts = outcome.calls.filter((call) => call.includes("restart"));
  assert.deepEqual(restarts, []);
});

test("a verb other than stop or restart exits 2 and calls neither incus nor the harness", async () => {
  const box = await sandbox(0);
  const outcome = await invoke(box, ["rm", "-rf", "/"]);
  assert.equal(outcome.code, 2);
  assert.match(outcome.stderr, /usage: kore-agent-panes stop --yes/);
  assert.deepEqual(outcome.calls, []);
});

test("the wrapper carries no comments beyond its shebang", async () => {
  const script = await readRoot(WRAPPER);
  const body = script.split("\n").slice(1).join("\n");
  assert.doesNotMatch(body, /^\s*#/m);
  assert.doesNotMatch(body, / #/);
});
