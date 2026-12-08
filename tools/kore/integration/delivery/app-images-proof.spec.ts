import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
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

function cleanGitEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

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
  '    printf \'{"conclusion":"%s","jobs":[{"name":"app-images / sign","conclusion":"%s","steps":%s},{"name":"verify","conclusion":"%s","steps":[]}]}\\n\' "$conclusion" "$conclusion" "$steps" "${GH_VERIFY_CONCLUSION:-success}"',
  "    exit 0",
  "    ;;",
  "esac",
  "exit 1",
];

function recorder(name: string): string[] {
  return ["#!/usr/bin/env bash", `echo "${name} $*" >> "$STUB_LOG"`, "exit 1"];
}

const koreStub = [
  "#!/usr/bin/env bash",
  'if [[ "$1" == "app-images" ]]; then echo \'{"version":"1.2.3"}\'; exit 0; fi',
  "if git -C \"$2\" log -1 --format=%B | grep -q '^Safety-pattern: '; then echo '{\"failures\":[]}'; exit 0; fi",
  'echo \'{"failures":["the registry could not be read"]}\'',
  "exit 1",
];

function proof(args: string[], env: Record<string, string> = {}) {
  const path = `${bin}:${process.env["PATH"] ?? ""}`;
  return spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: path,
      HOME: dir,
      STUB_DIR: dir,
      STUB_LOG: log,
      KORE_PROOF_STATE: state,
      KORE_PROOF_DIR: join(dir, "rehearse"),
      KORE_PROOF_REMOTE: remote,
      KORE_PROOF_POLL_SECONDS: "0",
      ...env,
    }),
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
    env: cleanGitEnv(),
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
  spawnSync("git", ["init", "--bare", "--quiet", "-b", "main", remote], {
    env: cleanGitEnv(),
  });
  stub("gh", ghStub);
  stub("docker", recorder("docker"));
  stub("cosign", recorder("cosign"));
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
  expect(result.stdout).toMatch(
    /^fail: .*refused it: .*no Safety-pattern trailer/m,
  );
});

test("rehearse refuses the failing head only when kore eval refused it for the missing trailer", () => {
  stub("kore-stub", koreStub);
  const result = proof(["rehearse"], {
    KORE_PROOF_KORE: join(bin, "kore-stub"),
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/did not behave as expected/);
  expect(result.stdout).not.toMatch(/^fail:/m);
});

test("rehearse says where the kore eval report is, because kore eval writes it to a file and prints nothing above the message", () => {
  stub("kore-stub", koreStub);
  const result = proof(["rehearse"], {
    KORE_PROOF_KORE: join(bin, "kore-stub"),
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    `read the kore eval report at ${join(dir, "rehearse", "app.fail.eval.json")}`,
  );
  expect(result.stderr).not.toMatch(/report above/);
});

test("rehearse calls no GitHub, no registry and no signing tool, and succeeds", () => {
  const result = proof(["rehearse"]);
  expect(result.status).toBe(0);
  expect(calls()).toEqual([]);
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

test("run pushes the fixture, caller and signed commits in order, the failing head first and the signed head last", () => {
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
  expect(result.stderr).toMatch(
    /move .* aside, then run with that commit's 40-character SHA/,
  );
});

test("run stops when the verify job fails, even when the failing head fails at the eval step", () => {
  writeFileSync(join(dir, "conclusions"), "failure\nsuccess\n");
  const result = proof(["run", koreSha], { GH_VERIFY_CONCLUSION: "failure" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/verify job ended failure, not success/);
});

test("run tells the main session to move the state aside for a kore fix, and reruns only a transient failure", () => {
  writeFileSync(join(dir, "conclusions"), "failure\nfailure\n");
  const result = proof(["run", koreSha]);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/only for a transient failure/);
  expect(result.stderr).toMatch(
    /run all jobs of that workflow run again on GitHub, only for a transient failure/,
  );
  expect(result.stderr).not.toMatch(/rerun that run/);
  expect(result.stderr).toMatch(
    /move .* aside, then run with that commit's 40-character SHA/,
  );
});

test("run with a new kore SHA after the state is moved aside pushes a first commit with no old workflow or flags", () => {
  writeFileSync(
    join(dir, "conclusions"),
    "failure\nsuccess\nfailure\nsuccess\n",
  );
  expect(proof(["run", koreSha]).status).toBe(0);
  renameSync(state, `${state}.old`);
  const newSha = "b".repeat(40);
  expect(proof(["run", newSha]).status).toBe(0);
  const newCommitA = readFileSync(state, "utf8").match(
    /^commit-a=(\w+)$/m,
  )?.[1];
  expect(newCommitA).toBeDefined();
  const tree = remoteGit("ls-tree", "-r", "--name-only", newCommitA ?? "");
  expect(tree).not.toMatch(/\.github\/workflows\/app-images\.yml/);
  expect(tree).not.toMatch(/flags\.yaml/);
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
