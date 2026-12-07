import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
  chmodSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, beforeEach, expect, test } from "vitest";

const script = fileURLToPath(new URL("./app-images-proof.sh", import.meta.url));
const koreRoot = fileURLToPath(new URL("../../", import.meta.url));
const repo = "corekraft/example-app-images";
const koreSha = "a".repeat(40);

let dir: string;
let bin: string;
let log: string;
let remote: string;
let state: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

const ghStub = [
  "#!/usr/bin/env bash",
  'echo "$*" >> "$STUB_LOG"',
  'if [[ -n "${GH_FAIL_ON:-}" && "$*" == *"$GH_FAIL_ON"* && ! -e "$STUB_DIR/failed-once" ]]; then',
  '  touch "$STUB_DIR/failed-once"',
  '  echo "gh: simulated failure" >&2',
  "  exit 1",
  "fi",
  'case "$1 $2" in',
  '  "repo view")',
  '    if [[ -e "$STUB_DIR/repo" ]]; then echo \'{"name":"example-app-images"}\'; exit 0; fi',
  "    exit 1",
  "    ;;",
  '  "repo create")',
  '    touch "$STUB_DIR/repo"',
  "    exit 0",
  "    ;;",
  '  "run list")',
  '    n=$(( $(cat "$STUB_DIR/runs" 2>/dev/null || echo 0) + 1 ))',
  '    echo "$n" > "$STUB_DIR/runs"',
  '    conclusion="$(sed -n "${n}p" "$STUB_DIR/conclusions")"',
  '    echo "$conclusion" > "$STUB_DIR/run-$n"',
  '    printf \'[{"databaseId":%s,"status":"completed","conclusion":"%s","url":"https://github.com/corekraft/example-app-images/actions/runs/%s"}]\\n\' "$n" "$conclusion" "$n"',
  "    exit 0",
  "    ;;",
  '  "run view")',
  '    if [[ "$*" == *--log-failed* ]]; then echo "${GH_FAILED_LOG:-the head commit has no Safety-pattern trailer}"; exit 0; fi',
  '    conclusion="$(cat "$STUB_DIR/run-$3")"',
  '    if [[ "$conclusion" == "success" ]]; then',
  '      steps=\'[{"name":"Evaluate each image; a failing eval stops the run before any signature","conclusion":"success"},{"name":"Sign each image digest, keylessly","conclusion":"success"}]\'',
  "    else",
  '      steps=\'[{"name":"Evaluate each image; a failing eval stops the run before any signature","conclusion":"failure"},{"name":"Sign each image digest, keylessly","conclusion":"skipped"}]\'',
  "    fi",
  '    printf \'{"conclusion":"%s","jobs":[{"name":"sign","conclusion":"%s","steps":%s}]}\\n\' "$conclusion" "$conclusion" "$steps"',
  "    exit 0",
  "    ;;",
  "esac",
  "exit 1",
];

function proof(args: string[], env: Record<string, string> = {}) {
  return spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env["PATH"] ?? ""}`,
      HOME: dir,
      STUB_DIR: dir,
      STUB_LOG: log,
      KORE_PROOF_STATE: state,
      KORE_PROOF_DIR: join(dir, "rehearse"),
      KORE_PROOF_REMOTE: remote,
      KORE_PROOF_POLL_SECONDS: "0",
      ...env,
    },
  });
}

function calls(): string[] {
  return existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean)
    : [];
}

function remoteGit(...args: string[]): string {
  return spawnSync("git", ["--git-dir", remote, ...args], {
    encoding: "utf8",
  }).stdout;
}

beforeAll(() => {
  execFileSync("npm", ["--prefix", koreRoot, "run", "build", "--silent"]);
}, 300_000);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-proof-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  log = join(dir, "calls.log");
  state = join(dir, "state");
  remote = join(dir, "example-app-images.git");
  spawnSync("git", ["init", "--bare", "--quiet", "-b", "main", remote]);
  stub("gh", ghStub);
  writeFileSync(join(dir, "conclusions"), "failure\nsuccess\n");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("rehearse refuses to run where GitHub Actions runs it, because it is for the local host only", () => {
  const result = proof(["rehearse"], { GITHUB_ACTIONS: "true" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/local host/);
});

test("rehearse shows one pass with the Safety-pattern trailer and one failure without it", () => {
  const result = proof(["rehearse"]);
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/^pass: .*Safety-pattern/m);
  expect(result.stdout).toMatch(/^fail: .*no Safety-pattern trailer/m);
});

test("rehearse calls no GitHub and no registry", () => {
  proof(["rehearse"]);
  expect(calls().filter((call) => !call.startsWith("kore "))).toEqual([]);
});

test("run refuses a kore SHA that is not 40 characters before it calls anything", () => {
  const result = proof(["run", "abc123"]);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/40-character/);
  expect(calls()).toEqual([]);
});

test("run creates only the repository the decision names and deletes nothing", () => {
  const result = proof(["run", koreSha]);
  expect(result.status).toBe(0);
  const gh = calls().filter((call) => !call.startsWith("kore "));
  expect(gh.filter((call) => call.startsWith("repo create"))).toEqual([
    `repo create ${repo} --private`,
  ]);
  expect(gh.join("\n")).not.toMatch(/delete|DELETE|repo edit|package/);
  expect(remoteGit("rev-list", "--count", "main").trim()).toBe("3");
});

test("run pushes the three commits of Step 3 in order, the failing head first and the signed head last", () => {
  writeFileSync(join(dir, "conclusions"), "failure\nsuccess\n");
  const result = proof(["run", koreSha]);
  expect(result.status).toBe(0);
  expect(remoteGit("rev-list", "--count", "main").trim()).toBe("3");
  const messages = remoteGit("log", "--reverse", "--format=%B%x00", "main")
    .split("\x00")
    .map((message) => message.trim());
  expect(messages[0]).toBe("chore: start the app");
  expect(messages[1]).not.toMatch(/Safety-pattern/);
  expect(messages[2]).toMatch(/Safety-pattern: feature-flagged/);
  expect(
    remoteGit("show", "main~1:.github/workflows/app-images.yml"),
  ).toContain(`corekraft/kore/.github/workflows/app-images.yml@${koreSha}`);
  expect(result.stdout).toMatch(/actions\/runs\/1/);
  expect(result.stdout).toMatch(/actions\/runs\/2/);
});

test("run stops when the failing head does not fail at the eval step", () => {
  writeFileSync(join(dir, "conclusions"), "success\nsuccess\n");
  const result = proof(["run", koreSha]);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/did not fail at the eval step/);
});

test("run stops when the failing head fails at the eval step for another reason than the missing trailer", () => {
  writeFileSync(join(dir, "conclusions"), "failure\nsuccess\n");
  const result = proof(["run", koreSha], {
    GH_FAILED_LOG: "kore eval: the registry could not be read",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(
    /not because of the missing Safety-pattern trailer/,
  );
});

test("run continues after a first try that stopped, without creating the repository or pushing a commit twice", () => {
  const first = proof(["run", koreSha], { GH_FAIL_ON: "run list" });
  expect(first.status).toBe(1);
  const second = proof(["run", koreSha]);
  expect(second.status).toBe(0);
  expect(calls().filter((call) => call.startsWith("repo create"))).toHaveLength(
    1,
  );
  expect(remoteGit("rev-list", "--count", "main").trim()).toBe("3");
});
