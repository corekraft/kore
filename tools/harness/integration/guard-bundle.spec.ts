import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, it } from "vitest";
import { cleanGitEnv } from "../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const checkout = resolve(here, "../../..");
const fullBundle = resolve(checkout, "skills/bin/harness.mjs");
const guardBundle = resolve(checkout, "skills/bin/harness-guard.mjs");

const { CLAUDE_PROJECT_DIR: _project, ...inherited } = cleanGitEnv();

const runWith = (
  bundle: string,
  payload: unknown,
  input = JSON.stringify(payload),
) =>
  spawnSync("node", [bundle, "hook", "guard"], {
    input,
    encoding: "utf8",
    env: { ...inherited, KORE_ROOT: "/nonexistent" },
  });

describe.each([
  ["the full bundle", fullBundle],
  ["the guard-only bundle", guardBundle],
])("%s", (_name, bundle) => {
  const run = (payload: unknown, input?: string) =>
    runWith(bundle, payload, input);

  it("cli: exits 2 and explains on stderr when blocking", () => {
    const result = run({
      tool_name: "Bash",
      tool_input: { command: "k3d cluster delete kore-local" },
    });
    assert.equal(result.status, 2);
    assert.match(result.stderr, /destructive/);
  });

  it("cli: exits 0 silently when allowing", () => {
    const result = run({
      tool_name: "Bash",
      tool_input: { command: "git status" },
    });
    assert.equal(result.status, 0);
    assert.equal(result.stderr, "");
  });

  it("cli: warns through additionalContext without blocking", () => {
    const result = run({
      tool_name: "Write",
      cwd: checkout,
      tool_input: {
        file_path: `${checkout}/apps/web/d.yaml`,
        content: "image: web:1\n",
      },
    });
    assert.equal(result.status, 0);
    assert.match(
      JSON.parse(result.stdout).hookSpecificOutput.additionalContext,
      /image-digest/,
    );
  });

  it("cli: malformed input fails open", () => {
    const result = run(undefined, "not json");
    assert.equal(result.status, 0);
  });
});

const SAME_CALLS: [string, unknown, string | undefined][] = [
  [
    "a destructive command",
    {
      tool_name: "Bash",
      tool_input: { command: "k3d cluster delete kore-local" },
    },
    undefined,
  ],
  [
    "an ordinary command",
    { tool_name: "Bash", tool_input: { command: "git status" } },
    undefined,
  ],
  [
    "a write that gets a warning",
    {
      tool_name: "Write",
      cwd: checkout,
      tool_input: {
        file_path: `${checkout}/apps/web/d.yaml`,
        content: "image: web:1\n",
      },
    },
    undefined,
  ],
  ["malformed input", undefined, "not json"],
];

it.each(SAME_CALLS)(
  "the full bundle and the guard-only bundle give the same status and output for %s",
  (_label, payload, input) => {
    const full = runWith(fullBundle, payload, input);
    const only = runWith(guardBundle, payload, input);
    assert.deepEqual(
      { status: only.status, stdout: only.stdout, stderr: only.stderr },
      { status: full.status, stdout: full.stdout, stderr: full.stderr },
    );
  },
);

const median = (xs: number[]) =>
  [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)] as number;
const elapsed = (fn: () => void): number => {
  const start = performance.now();
  fn();
  return performance.now() - start;
};

const timeInTurns = (fns: (() => void)[], rounds = 9): number[] => {
  const samples = fns.map((): number[] => []);
  for (let round = 0; round < rounds; round++) {
    fns.forEach((fn, i) => samples[i]?.push(elapsed(fn)));
  }
  return samples.map(median);
};

const project = mkdtempSync(join(tmpdir(), "guard-timing-"));
afterAll(() => rmSync(project, { recursive: true, force: true }));

const { KORE_ROOT: _root, ...timingEnv } = inherited;
const compileCache = join(project, ".kore", "compile-cache");

const runGuard = (payload: unknown) =>
  spawnSync("node", [guardBundle, "hook", "guard"], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: cleanGitEnv({
      ...timingEnv,
      CLAUDE_PROJECT_DIR: project,
      NODE_COMPILE_CACHE: compileCache,
    }),
  });

it("cli: the guard-only bundle, with its compile cache warm, adds at most 150 ms to the bare node startup, recording its events", () => {
  mkdirSync(join(project, "infra", "plans"), { recursive: true });
  execFileSync("git", ["-C", project, "init", "-q"], {
    env: cleanGitEnv(),
  });
  const call = (command: string) => ({
    session_id: "timing",
    tool_name: "Bash",
    tool_input: { command },
  });
  const allowedCall = call("git status");
  const blockedCall = call("k3d cluster delete kore-local");
  assert.equal(runGuard(allowedCall).status, 0);
  assert.equal(runGuard(blockedCall).status, 2);
  const [baseline = 0, allowed = 0, blocked = 0] = timeInTurns([
    () => spawnSync("node", ["-e", "0"], { env: cleanGitEnv() }),
    () => runGuard(allowedCall),
    () => runGuard(blockedCall),
  ]);
  for (const [path, ms] of [
    ["an allowed call", allowed],
    ["a blocked call", blocked],
  ] as const) {
    assert.ok(
      ms <= baseline + 150,
      `${path}: guard median ${ms.toFixed(0)} ms exceeds node baseline ${baseline.toFixed(0)} ms + 150 ms`,
    );
  }
}, 30_000);
