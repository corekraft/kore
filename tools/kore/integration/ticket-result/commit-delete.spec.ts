import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { cleanGitEnv } from "./git-env-support.js";
import { commitResult, unpackResult } from "../../src/ticket-result/index.js";

const run = promisify(execFile);
const ticket = 1234;
const MESSAGE = "docs: remove the old note";
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const git = async (cwd: string, ...args: string[]) =>
  (
    await run("git", ["-C", cwd, ...args], { env: cleanGitEnv() })
  ).stdout.trim();

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "ticket-result-delete-"));
  dirs.push(dir);
  const repository = join(dir, "repository");
  await mkdir(join(repository, "docs"), { recursive: true });
  await writeFile(join(repository, "docs", "gone.md"), "hello\n");
  await git(repository, "init", "-q", "-b", "main");
  await git(repository, "config", "user.name", "T");
  await git(repository, "config", "user.email", "t@example.invalid");
  await git(repository, "add", "-A");
  await git(repository, "commit", "-q", "-m", "base");
  return {
    dir,
    repository,
    worktree: join(dir, "worktree"),
    base: await git(repository, "rev-parse", "HEAD"),
  };
}

async function deleteResult(f: { dir: string; base: string }): Promise<string> {
  const digest = sha(`${ticket}\n${f.base}\ndocs/gone.md\u0000deleted\n`);
  const file = join(f.dir, "result.json");
  await writeFile(
    file,
    JSON.stringify({
      ticket,
      base: f.base,
      digest,
      named: ["docs/gone.md"],
      files: [{ path: "docs/gone.md", deleted: true }],
    }),
  );
  return file;
}

async function refuseFirstCommit(f: { dir: string; repository: string }) {
  const marker = join(f.dir, "refused-once");
  const hook = join(f.repository, ".git", "hooks", "pre-commit");
  await mkdir(join(f.repository, ".git", "hooks"), { recursive: true });
  await writeFile(
    hook,
    `#!/bin/sh\nif [ ! -f "${marker}" ]; then\n  touch "${marker}"\n  echo "hook refused this commit" >&2\n  exit 1\nfi\nexit 0\n`,
  );
  await chmod(hook, 0o755);
}

test("a deletion that a commit hook refused on the first run commits on the second run", async () => {
  const f = await fixture();
  const resultFile = await deleteResult(f);
  await refuseFirstCommit(f);
  const { digest } = await unpackResult(resultFile, f.repository, f.worktree);

  await expect(
    commitResult(resultFile, f.worktree, digest, MESSAGE),
  ).rejects.toThrow(/hook refused this commit/);

  const commit = await commitResult(resultFile, f.worktree, digest, MESSAGE);

  expect(commit).toBe(await git(f.worktree, "rev-parse", "HEAD"));
  expect(
    await git(f.worktree, "show", "--name-status", "--format=", "HEAD"),
  ).toBe("D\tdocs/gone.md");
});
