import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

/**
 * The caller's environment without the git variables (under a git hook GIT_DIR
 * names the real repository, which a fixture's git would read or rewrite, #368)
 * and without any pull request commit id, which each case sets itself.
 */
function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (
      value !== undefined &&
      !name.startsWith("GIT_") &&
      !name.startsWith("SCAN_PR_")
    ) {
      env[name] = value;
    }
  }
  return env;
}

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    env: cleanGitEnv(),
  }).trim();
}

async function commit(
  dir: string,
  file: string,
  text: string,
): Promise<string> {
  await writeFile(join(dir, file), text);
  git(dir, ["add", file]);
  git(dir, ["commit", "-q", "-m", `add ${file}`]);
  return git(dir, ["rev-parse", "HEAD"]);
}

interface Fixture {
  dir: string;
  stubDir: string;
  main: string;
  mergeBase: string;
  feature: string;
  stale: string;
  unrelated: string;
}

/**
 * main moves on after the feature branch forks, and a stale branch holds a
 * commit no pull request adds. A pull request's scan must read the feature
 * branch's own commits, never the stale branch, and never stop at the base's tip.
 */
async function fixture(): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), "secret-history-"));
  const stubDir = await mkdtemp(join(tmpdir(), "trufflehog-stub-"));
  // The stub stands in for trufflehog: it prints the arguments it was given.
  const stub = join(stubDir, "trufflehog");
  await writeFile(stub, "#!/usr/bin/env bash\nprintf '%s\\n' \"$@\"\n");
  await chmod(stub, 0o755);

  git(dir, ["init", "-q", "-b", "main"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  git(dir, ["config", "user.email", "scan@example.com"]);
  git(dir, ["config", "user.name", "scan"]);
  const mergeBase = await commit(dir, "base.txt", "base\n");
  git(dir, ["checkout", "-q", "-b", "feature"]);
  const feature = await commit(dir, "feature.txt", "feature\n");
  git(dir, ["checkout", "-q", "main"]);
  const main = await commit(dir, "main.txt", "main moved on\n");
  git(dir, ["checkout", "-q", "-b", "stale", mergeBase]);
  const stale = await commit(dir, "leak.txt", "stale branch\n");
  git(dir, ["checkout", "-q", "--orphan", "unrelated"]);
  const unrelated = await commit(dir, "other.txt", "no shared history\n");
  git(dir, ["checkout", "-q", "main"]);
  return { dir, stubDir, main, mergeBase, feature, stale, unrelated };
}

/** Runs the range script in the fixture, with the stub first on PATH. */
async function scan(
  fx: Fixture,
  commitIds: Record<string, string>,
  args: string[] = ["--fail"],
) {
  const { root } = await loadRepository("local");
  const script = join(root, "tools/kore/scripts/secret-history.sh");
  const env = cleanGitEnv();
  env.PATH = `${fx.stubDir}${delimiter}${process.env.PATH ?? ""}`;
  Object.assign(env, commitIds);
  return spawnSync("bash", [script, ...args], {
    cwd: fx.dir,
    encoding: "utf8",
    env,
  });
}

test("a pull request scans only the commits between its merge base and its head", async () => {
  const fx = await fixture();
  const result = await scan(fx, {
    SCAN_PR_BASE_SHA: fx.main,
    SCAN_PR_HEAD_SHA: fx.feature,
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    [
      "git",
      "file://.",
      "--branch",
      fx.feature,
      "--since-commit",
      fx.mergeBase,
      "--fail",
      "",
    ].join("\n"),
  );
  assert.ok(!result.stdout.includes(fx.stale), "a stale branch is never named");
});

test("a push to main scans the full history of main and no other branch", async () => {
  const fx = await fixture();
  const result = await scan(fx, {});
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    result.stdout,
    ["git", "file://.", "--branch", fx.main, "--fail", ""].join("\n"),
  );
  assert.ok(
    !result.stdout.includes("--since-commit"),
    "main is scanned from its first commit",
  );
  assert.ok(!result.stdout.includes(fx.stale), "a stale branch is never named");
});

test("a pull request that gives only one of its two commit ids fails closed before any scan", async () => {
  const fx = await fixture();
  const onlyHead = await scan(fx, { SCAN_PR_HEAD_SHA: fx.feature });
  assert.notEqual(onlyHead.status, 0);
  assert.match(onlyHead.stderr, /SCAN_PR_BASE_SHA/);
  assert.equal(onlyHead.stdout, "", "trufflehog is never started");

  const onlyBase = await scan(fx, { SCAN_PR_BASE_SHA: fx.main });
  assert.notEqual(onlyBase.status, 0);
  assert.match(onlyBase.stderr, /SCAN_PR_HEAD_SHA/);
  assert.equal(onlyBase.stdout, "", "trufflehog is never started");
});

test("a pull request with no history in common with its base fails closed and names the fix", async () => {
  const fx = await fixture();
  const result = await scan(fx, {
    SCAN_PR_BASE_SHA: fx.main,
    SCAN_PR_HEAD_SHA: fx.unrelated,
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /merge base/);
  assert.match(result.stderr, /fetch-depth: 0/);
  assert.equal(result.stdout, "", "trufflehog is never started");
});
