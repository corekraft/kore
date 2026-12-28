import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { cleanGitEnv } from "./git-env-support.js";
import { commitResult, unpackResult } from "../../src/ticket-result/index.js";

const run = promisify(execFile);
const ticket = 1234;
const dirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});

const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const git = async (cwd: string, ...args: string[]) =>
  (await run("git", ["-C", cwd, ...args], { env: cleanGitEnv() })).stdout.trim();

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "ticket-result-commit-"));
  dirs.push(dir);
  const repository = join(dir, "repository");
  await mkdir(join(repository, "docs"), { recursive: true });
  await writeFile(join(repository, "docs", "old.md"), "hello\n");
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

async function renameResult(
  f: { dir: string; base: string },
  oldPath: string,
  newPath: string,
  content: string,
): Promise<string> {
  const contentHash = sha(content);
  const digest = sha(
    `${ticket}\n${f.base}\n${newPath}\u0000100644\u0000${contentHash}\n${oldPath}\u0000deleted\n`,
  );
  const file = join(f.dir, "result.json");
  const result = {
    ticket,
    base: f.base,
    digest,
    named: [oldPath, newPath],
    files: [
      {
        path: newPath,
        mode: "100644",
        content: Buffer.from(content).toString("base64"),
      },
      {
        path: oldPath,
        deleted: true,
      },
    ],
  };
  await writeFile(file, JSON.stringify(result));
  return file;
}

test("a second commit of a rename result gives the same commit", async () => {
  const f = await fixture();
  const resultFile = await renameResult(f, "docs/old.md", "docs/new.md", "hello\n");

  const { digest } = await unpackResult(resultFile, f.repository, f.worktree);
  const commit1 = await commitResult(
    resultFile,
    f.worktree,
    digest,
    "refactor: rename old.md to new.md",
  );

  const commit2 = await commitResult(
    resultFile,
    f.worktree,
    digest,
    "refactor: rename old.md to new.md",
  );

  expect(commit1).toBe(commit2);
});
