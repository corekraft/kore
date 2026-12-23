import { execFileSync, spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { madeUpSecrets } from "../../../image-secret-scan/made-up-secrets.mjs";
import { findRoot } from "../../src/config/index.js";
import { main } from "../../src/testing/index.js";

const LEAK = "leak.txt";
const secrets = madeUpSecrets();
const names = secrets.map(({ name }) => name).sort();

const cleanEnv = (): Record<string, string | undefined> =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) => !name.startsWith("GIT_") && !name.startsWith("SCAN_PR_"),
    ),
  );

const git = (...args: string[]): string =>
  execFileSync(
    "git",
    ["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
    { cwd: repo, encoding: "utf8", env: cleanEnv() },
  ).trim();

let root: string;
let repo: string;

function commit(...message: string[]): void {
  git("add", "-A");
  git("commit", "-q", ...message.flatMap((part) => ["-m", part]));
}

beforeEach(async () => {
  root = await findRoot();
  repo = await mkdtemp(join(tmpdir(), "secret-rules-"));
  for (const file of [
    "tools/image-secret-scan/rules.yaml",
    "tools/kore/scripts/secret-history.sh",
    ".trufflehog-exclude",
    ".trufflehog-exclude-tree",
  ]) {
    await mkdir(dirname(join(repo, file)), { recursive: true });
    await cp(join(root, file), join(repo, file));
  }
  git("init", "-q", "-b", "main");
  git("config", "user.name", "kore-test");
  git("config", "user.email", "test@example.com");
  commit("chore: start");
  await writeFile(
    join(repo, LEAK),
    secrets.map(({ value }) => `${value}\n`).join(""),
  );
  commit("chore: add a file", "Safety-pattern: no-behaviour-change");
});

afterEach(async () => {
  await rm(repo, { recursive: true, force: true });
});

async function scanned(start: string) {
  const mise = await readFile(join(root, ".mise.toml"), "utf8");
  const command = mise
    .split("\n")
    .find((line) => line.startsWith(`  "${start}`))
    ?.replace(/^ {2}"(.*)",$/, "$1");
  expect(
    command,
    `scan-secrets has a command that starts ${start}`,
  ).toBeDefined();
  const result = spawnSync(
    "bash",
    ["-o", "pipefail", "-c", `${command} --no-verification --json`],
    { cwd: repo, encoding: "utf8", env: cleanEnv() },
  );
  const rules = result.stdout
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line) as { ExtraData?: { name?: string } })
    .map((found) => String(found.ExtraData?.name));
  return { status: result.status, rules: [...new Set(rules)].sort() };
}

test("the history scan of scan-secrets finds a made-up value of each rule that a later commit deletes", async () => {
  git("rm", "-q", LEAK);
  commit("chore: delete the file");

  expect(await scanned("tools/kore/scripts/secret-history.sh")).toEqual({
    status: 183,
    rules: names,
  });
});

test("the tree scan of scan-secrets finds a made-up value of each rule in a tracked file", async () => {
  expect(await scanned("git ls-files ")).toEqual({ status: 123, rules: names });
});

test("the plaintext scan of app-check finds a made-up value of each rule, by file, line and rule", async () => {
  const written: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
    written.push(String(chunk));
    return true;
  });

  const code = await main([
    "app-check",
    repo,
    "--base",
    git("rev-parse", "HEAD~1"),
    "--plaintext-scan",
  ]);

  const report = JSON.parse(written.join("")) as { failures: string[] };
  expect(code).toBe(1);
  expect(
    report.failures.filter((one) => one.includes("plaintext-secret:")),
  ).toEqual(
    secrets.map(
      ({ name }, index) => `${LEAK}:${index + 1}: plaintext-secret:${name}`,
    ),
  );
});
