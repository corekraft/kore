import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  cleanGitEnv,
  ghStub,
  gitStub,
  pushOutsideCommit,
} from "./app-images-proof-support.js";

const script = fileURLToPath(new URL("./app-images-proof.sh", import.meta.url));
const seedFixture = fileURLToPath(
  new URL(
    "./fixtures/app-images/.github/workflows/seed-package.yml",
    import.meta.url,
  ),
);

const koreSha = "a".repeat(40);

let dir: string;
let bin: string;
let log: string;
let gitLog: string;
let remote: string;
let state: string;

function stub(name: string, lines: string[]): void {
  const path = join(bin, name);
  writeFileSync(path, `${lines.join("\n")}\n`);
  chmodSync(path, 0o755);
}

function proofScript(args: string[], extra: Record<string, string> = {}) {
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
      KORE_PROOF_REMOTE: remote,
      KORE_PROOF_POLL_SECONDS: "0",
      ...extra,
    }),
  });
}

function seed() {
  return proofScript(["seed"]);
}

function ghCalls(): string[] {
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
  return execFileSync("git", ["--git-dir", remote, ...args], {
    encoding: "utf8",
    env: cleanGitEnv(),
  });
}

function mainWithoutSeedWorkflow(): string {
  const work = join(dir, "main-setup");
  const git = (...args: string[]) =>
    execFileSync(
      "git",
      [
        "-C",
        work,
        "-c",
        "user.name=setup",
        "-c",
        "user.email=setup@kore.internal",
        ...args,
      ],
      { encoding: "utf8", env: cleanGitEnv() },
    );
  execFileSync("git", ["clone", "--quiet", remote, work], {
    encoding: "utf8",
    env: cleanGitEnv(),
  });
  writeFileSync(join(work, "README.md"), "the app\n");
  git("add", "README.md");
  git("commit", "-q", "-m", "chore: start the app");
  git("push", "-q", "origin", "HEAD:main");
  return remoteGit("rev-parse", "main").trim();
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "app-images-seed-"));
  bin = join(dir, "bin");
  mkdirSync(bin);
  log = join(dir, "calls.log");
  gitLog = join(dir, "git.log");
  state = join(dir, "state");
  remote = join(dir, "example-app-images.git");
  execFileSync("git", ["init", "--bare", "--quiet", "-b", "main", remote], {
    env: cleanGitEnv(),
  });
  stub("gh", ghStub);
  stub("git", gitStub);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

test("seed adds only the seed workflow file to main, with skip ci in its subject, and pushes without force", () => {
  const before = mainWithoutSeedWorkflow();
  const result = seed();
  expect(result.status).toBe(0);
  expect(remoteGit("rev-list", "--count", `${before}..main`).trim()).toBe("1");
  expect(
    remoteGit("show", "--name-only", "--format=%s", "main")
      .split("\n")
      .filter(Boolean),
  ).toEqual([
    "ci: seed the package workflow [skip ci]",
    ".github/workflows/seed-package.yml",
  ]);
  expect(remoteGit("show", "main:.github/workflows/seed-package.yml")).toBe(
    readFileSync(seedFixture, "utf8"),
  );
  expect(
    gitCalls().filter((call) => /push.*(--force|-f |\+)/.test(call)),
  ).toEqual([]);
});

test("seed makes no commit when main already has the same seed workflow file", () => {
  mainWithoutSeedWorkflow();
  expect(seed().status).toBe(0);
  const afterFirst = remoteGit("rev-parse", "main").trim();
  const second = seed();
  expect(second.status).toBe(0);
  expect(second.stdout).toMatch(/no commit/);
  expect(remoteGit("rev-parse", "main").trim()).toBe(afterFirst);
});

test("seed calls no GitHub command and writes no proof state, so it needs no gh login", () => {
  mainWithoutSeedWorkflow();
  expect(seed().status).toBe(0);
  expect(ghCalls()).toEqual([]);
  expect(existsSync(state)).toBe(false);
});

test("run pushes its fixture change on top of a commit that moved main past its work folder", () => {
  writeFileSync(join(dir, "conclusions"), "failure\nsuccess\n");
  expect(proofScript(["run", koreSha], { GH_FAIL_ON: "run list" }).status).toBe(
    1,
  );
  pushOutsideCommit(remote, join(dir, "outside"));
  expect(proofScript(["run", koreSha]).status).toBe(0);
  expect(
    remoteGit("log", "--reverse", "--format=%s", "main")
      .split("\n")
      .filter(Boolean),
  ).toEqual([
    "chore: start the app",
    "ci: call the app images workflow",
    "docs: add a note from outside the proof",
    "feat: add the new checkout",
  ]);
});

test("the seed image carries the source label of undercurrent and the seed-probe-linked name is a choice", () => {
  const workflow = readFileSync(seedFixture, "utf8");
  expect(workflow).toContain(
    "--label org.opencontainers.image.source=https://github.com/corekraft/undercurrent",
  );
  expect(workflow).toMatch(/^ {10}- seed-probe-linked$/m);
});

test("the check step of the seed workflow says how to fix each failure it prints", () => {
  const messages = readFileSync(seedFixture, "utf8")
    .split("\n")
    .filter((line) => line.includes(">&2"));
  expect(messages.length).toBeGreaterThan(0);
  for (const message of messages) {
    expect(message).toMatch(/Fix: /);
  }
});

test("the check step asks a person to check the control package is public, not to grant its token access", () => {
  const workflow = readFileSync(seedFixture, "utf8");
  expect(workflow).toContain(
    "Fix: check that the corekraft/kore/reference package is still public and that ghcr.io answers, then rerun the seed-package workflow",
  );
  expect(workflow).not.toMatch(/readable by this workflow's token/);
});

test("the check step asks a person to delete a public package, since GitHub cannot make it private again", () => {
  const workflow = readFileSync(seedFixture, "utf8");
  expect(workflow).toContain(
    "Fix: delete the package $NAME, set the organization's package settings so a new package starts private, then rerun the seed-package workflow",
  );
  expect(workflow).not.toMatch(/to private in its package settings/);
});

test("the check step of the seed workflow reads with curl -sS, so a failed read prints why", () => {
  const workflow = readFileSync(seedFixture, "utf8");
  expect(workflow).not.toMatch(/curl -s /);
  expect(workflow.match(/curl -sS /g)).toHaveLength(2);
});

test("seed stops and says to run the proof first when branch main of the repository is empty", () => {
  const result = seed();
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(
    /branch main of corekraft\/example-app-images is empty/,
  );
  expect(result.stderr).toMatch(/app-images-proof\.sh run/);
  expect(remoteGit("for-each-ref", "refs/heads").trim()).toBe("");
});
