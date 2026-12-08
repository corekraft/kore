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
import {
  cleanGitEnv,
  ghStub,
  gitStub,
  koreStub,
  recorder,
} from "./app-images-proof-support.js";

const script = fileURLToPath(new URL("./app-images-proof.sh", import.meta.url));
const koreRoot = fileURLToPath(new URL("../../", import.meta.url));
const repo = "corekraft/example-app-images";
const koreSha = "a".repeat(40);

let dir: string;
let bin: string;
let log: string;
let remote: string;
let state: string;
let gitLog: string;

function stub(name: string, lines: string[], _options?: object): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

function proof(args: string[], env: Record<string, string> = {}) {
  const path = `${bin}:${process.env["PATH"] ?? ""}`;
  return spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: cleanGitEnv({
      PATH: path,
      HOME: dir,
      STUB_DIR: dir,
      STUB_LOG: log,
      STUB_GIT_LOG: gitLog,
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

function gitCalls(): string[] {
  return existsSync(gitLog)
    ? readFileSync(gitLog, "utf8").split("\n").filter(Boolean)
    : [];
}

function remoteGit(...args: string[]): string {
  return spawnSync("git", ["--git-dir", remote, ...args], {
    encoding: "utf8",
    env: cleanGitEnv(),
  }).stdout;
}

function publishThenForget(): string {
  expect(proof(["run", koreSha]).status).toBe(0);
  const before = remoteGit("rev-parse", "main").trim();
  renameSync(state, `${state}.old`);
  rmSync(join(dir, "app-images-proof-work"), { recursive: true, force: true });
  return before;
}

beforeAll(() => {
  execFileSync("npm", ["--prefix", koreRoot, "run", "build", "--silent"]);
}, 300_000);

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-proof-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  log = join(dir, "calls.log");
  gitLog = join(dir, "git.log");
  state = join(dir, "state");
  remote = join(dir, "example-app-images.git");
  spawnSync("git", ["init", "--bare", "--quiet", "-b", "main", remote], {
    env: cleanGitEnv(),
  });
  stub("gh", ghStub);
  stub("git", gitStub, { env: cleanGitEnv() });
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

test("run with a new kore SHA, with the state and the work folder gone, adds commits on top of the repository that exists", () => {
  writeFileSync(
    join(dir, "conclusions"),
    "failure\nsuccess\nfailure\nsuccess\n",
  );
  expect(proof(["run", koreSha]).status).toBe(0);
  const before = remoteGit("rev-parse", "main").trim();
  renameSync(state, `${state}.old`);
  rmSync(join(dir, "app-images-proof-work"), { recursive: true, force: true });
  const result = proof(["run", "b".repeat(40)]);
  expect(result.status).toBe(0);
  expect(remoteGit("rev-list", "main").split("\n")).toContain(before);
  expect(remoteGit("rev-list", "--count", `${before}..main`).trim()).toBe("3");
  expect(
    gitCalls().filter((call) => /push.*(--force|-f |\+)/.test(call)),
  ).toEqual([]);
  expect(result.stdout).toMatch(/actions\/runs\/3/);
  expect(result.stdout).toMatch(/actions\/runs\/4/);
});

test("run stops before any push when git cannot read branch main of the remote, and says how to fix it", () => {
  const before = publishThenForget();
  rmSync(gitLog, { force: true });
  const result = proof(["run", "b".repeat(40)], {
    STUB_GIT_FAIL_ON: "ls-remote",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/could not read branch main/);
  expect(result.stderr).toMatch(/Fix:/);
  expect(gitCalls().filter((call) => / push /.test(call))).toEqual([]);
  expect(remoteGit("rev-parse", "main").trim()).toBe(before);
});

test("run after a failed read of the remote still syncs the work folder before its first push", () => {
  writeFileSync(
    join(dir, "conclusions"),
    "failure\nsuccess\nfailure\nsuccess\n",
  );
  const before = publishThenForget();
  const newSha = "b".repeat(40);
  expect(proof(["run", newSha], { STUB_GIT_FAIL_ON: "ls-remote" }).status).toBe(
    1,
  );
  expect(proof(["run", newSha]).status).toBe(0);
  expect(remoteGit("rev-list", "main").split("\n")).toContain(before);
});

test("run stops before any push when git cannot fetch branch main, and says how to fix it", () => {
  const before = publishThenForget();
  rmSync(gitLog, { force: true });
  const result = proof(["run", "b".repeat(40)], { STUB_GIT_FAIL_ON: "fetch" });
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/could not fetch branch main/);
  expect(result.stderr).toMatch(/Fix:/);
  expect(gitCalls().filter((call) => / push /.test(call))).toEqual([]);
  expect(remoteGit("rev-parse", "main").trim()).toBe(before);
});

test("run keeps refusing a new kore SHA while the state holds another one, and pushes nothing", () => {
  writeFileSync(state, `kore=${"c".repeat(40)}\n`);
  const result = proof(["run", koreSha]);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/the proof state holds kore/);
  expect(calls()).toEqual([]);
  expect(remoteGit("for-each-ref", "refs/heads").trim()).toBe("");
});
