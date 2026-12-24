import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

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

async function fixture(): Promise<Fixture> {
  const dir = await mkdtemp(join(tmpdir(), "secret-history-"));
  const stubDir = await mkdtemp(join(tmpdir(), "trufflehog-stub-"));
  const stub = join(stubDir, "trufflehog");
  await writeFile(
    stub,
    [
      "#!/usr/bin/env bash",
      "seen=' '",
      'for arg in "$@"; do',
      '  flag="${arg%%=*}"',
      '  case "$flag" in',
      "    --*)",
      '      case "$seen" in *" $flag "*) echo "$flag provided more than once" >&2; exit 1;; esac',
      '      seen="$seen$flag ";;',
      "  esac",
      "done",
      "printf '%s\\n' \"$@\"",
      "",
    ].join("\n"),
  );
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

async function rulesFile(): Promise<string> {
  const { root } = await loadRepository("local");
  return join(root, "tools/image-secret-scan/rules.yaml");
}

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
      "--no-verification",
      `--config=${await rulesFile()}`,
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
    [
      "git",
      "file://.",
      "--branch",
      fx.main,
      "--no-verification",
      `--config=${await rulesFile()}`,
      "--fail",
      "",
    ].join("\n"),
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

test("each secret scan uses the same rules: the history scan refuses to start when the rule file is missing, naming its path and the fix", async () => {
  const fx = await fixture();
  const { root } = await loadRepository("local");
  const tree = await mkdtemp(join(tmpdir(), "secret-history-tree-"));
  await mkdir(join(tree, "tools/kore/scripts"), { recursive: true });
  for (const name of ["secret-history.sh", "secret-rules.sh"]) {
    await copyFile(
      join(root, "tools/kore/scripts", name),
      join(tree, "tools/kore/scripts", name),
    );
  }
  const env = cleanGitEnv();
  env.PATH = `${fx.stubDir}${delimiter}${process.env.PATH ?? ""}`;
  Object.assign(env, {
    SCAN_PR_BASE_SHA: fx.main,
    SCAN_PR_HEAD_SHA: fx.feature,
  });
  const result = spawnSync(
    "bash",
    [join(tree, "tools/kore/scripts/secret-history.sh"), "--fail"],
    { cwd: fx.dir, encoding: "utf8", env },
  );
  assert.equal(result.status, 2);
  assert.equal(result.stdout, "", "trufflehog is never started");
  assert.equal(
    result.stderr,
    `The secret scan has no rule file at ${join(tree, "tools/image-secret-scan/rules.yaml")}, so nothing is scanned. Restore it with git checkout -- tools/image-secret-scan/rules.yaml, then rerun the scan.\n`,
  );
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
