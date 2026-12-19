import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, it } from "vitest";
import { cleanGitEnv } from "../../src/testing/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const bundle = resolve(repo, "skills/bin/harness.mjs");
const shipped = resolve(repo, ".github/commit-identities.json");
const { CLAUDE_PROJECT_DIR: _project, ...inherited } = cleanGitEnv();

const at = (local: string, domain: string) => `${local}@${domain}`;
const PROJECT = at("contributor", "users.noreply.github.com");
const WEB = at("noreply", "github.com");
const BOT = at("12345+release-bot[bot]", "users.noreply.github.com");
const MADE_UP = at("scratch", "example.invalid");
const LIST = `${JSON.stringify({
  addresses: [PROJECT, WEB],
  botSuffixes: ["[bot]@users.noreply.github.com"],
})}\n`;

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

interface Fixture {
  cwd: string;
  base: string;
  commit(author: string, committer: string, message: string): string;
}

function repoWithBase(listText: string = LIST): Fixture {
  const cwd = mkdtempSync(join(tmpdir(), "commit-identity-"));
  dirs.push(cwd);
  mkdirSync(join(cwd, "infra/plans"), { recursive: true });
  mkdirSync(join(cwd, ".github"), { recursive: true });
  writeFileSync(join(cwd, ".github/commit-identities.json"), listText);
  const gitWith = (env: Record<string, string>, ...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "commit.gpgSign=false",
        "-c",
        "core.hooksPath=.git/no-hooks",
        ...args,
      ],
      { cwd, env: { ...inherited, ...env }, encoding: "utf8" },
    ).trim();
  const identity = (author: string, committer: string) => ({
    GIT_AUTHOR_NAME: "Test Contributor",
    GIT_AUTHOR_EMAIL: author,
    GIT_COMMITTER_NAME: "Test Contributor",
    GIT_COMMITTER_EMAIL: committer,
  });
  gitWith({}, "init", "-q");
  gitWith(identity(PROJECT, PROJECT), "add", "--all");
  gitWith(
    identity(PROJECT, PROJECT),
    "commit",
    "-q",
    "--allow-empty",
    "-m",
    "base",
  );
  const base = gitWith({}, "rev-parse", "HEAD");
  return {
    cwd,
    base,
    commit(author, committer, message) {
      gitWith(
        identity(author, committer),
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        message,
      );
      return gitWith({}, "rev-parse", "HEAD");
    },
  };
}

function runCheck(fixture: Fixture, head: string) {
  return spawnSync(
    "node",
    [
      bundle,
      "hook",
      "commit-identity",
      "--base",
      fixture.base,
      "--head",
      head,
      "--strict",
    ],
    {
      cwd: fixture.cwd,
      encoding: "utf8",
      env: { ...inherited, CLAUDE_PROJECT_DIR: fixture.cwd },
    },
  );
}

it("passes a commit whose author and committer are the project noreply address", () => {
  const fixture = repoWithBase();
  const head = fixture.commit(PROJECT, PROJECT, "allowed");

  const check = runCheck(fixture, head);

  assert.equal(check.status, 0, check.stderr);
});

it("passes a commit whose author and committer are a bot address", () => {
  const fixture = repoWithBase();
  const head = fixture.commit(BOT, BOT, "bot");

  const check = runCheck(fixture, head);

  assert.equal(check.status, 0, check.stderr);
});

it("fails a made-up author and prints only the part after its @", () => {
  const fixture = repoWithBase();
  const head = fixture.commit(MADE_UP, PROJECT, "made up");

  const check = runCheck(fixture, head);

  assert.equal(check.status, 1);
  assert.match(check.stderr, /author/);
  assert.match(check.stderr, /example\.invalid/);
  assert.doesNotMatch(check.stderr, /scratch/);
});

it("fails a refused committer even when the author is allowed", () => {
  const fixture = repoWithBase();
  const head = fixture.commit(PROJECT, MADE_UP, "refused committer");

  const check = runCheck(fixture, head);

  assert.equal(check.status, 1);
  assert.match(check.stderr, /committer/);
  assert.doesNotMatch(check.stderr, /scratch/);
});

it("passes a bot commit under the list the repository ships", () => {
  const fixture = repoWithBase(readFileSync(shipped, "utf8"));
  const head = fixture.commit(BOT, BOT, "bot under the shipped list");

  const check = runCheck(fixture, head);

  assert.equal(check.status, 0, check.stderr);
});

it("fails a made-up author under the list the repository ships", () => {
  const fixture = repoWithBase(readFileSync(shipped, "utf8"));
  const head = fixture.commit(
    MADE_UP,
    MADE_UP,
    "made up under the shipped list",
  );

  const check = runCheck(fixture, head);

  assert.equal(check.status, 1);
  assert.match(check.stderr, /example\.invalid/);
});
