import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, expect, test } from "vitest";
import { cleanGitEnv } from "../delivery/app-images-proof-support.js";
import { unpackResult } from "../../src/ticket-result/index.js";

const run = promisify(execFile);
const ticket = 1234;
const token =
  ["ghp", "_"].join("") + "a1B2c3D4e5F6g7H8i9J0".repeat(2).slice(0, 36);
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
  const dir = await mkdtemp(join(tmpdir(), "ticket-result-scan-"));
  dirs.push(dir);
  const repository = join(dir, "repository");
  await mkdir(join(repository, "docs"), { recursive: true });
  await writeFile(join(repository, "docs", "base.md"), "base\n");
  await symlink("base.md", join(repository, "docs", "linked"));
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

async function oneFileResult(
  f: { dir: string; base: string },
  path: string,
  content: string,
) {
  const digest = sha(
    `${ticket}\n${f.base}\n${path}\u0000100644\u0000${sha(content)}\n`,
  );
  const file = join(f.dir, "result.json");
  await writeFile(
    file,
    JSON.stringify({
      ticket,
      base: f.base,
      digest,
      named: [path],
      files: [
        {
          path,
          mode: "100644",
          content: Buffer.from(content).toString("base64"),
        },
      ],
    }),
  );
  return file;
}

test("refuses a planted secret that the pinned trufflehog finds", async () => {
  const f = await fixture();
  const result = await oneFileResult(
    f,
    "docs/note.md",
    `key ${token}\n`,
  );

  await expect(
    unpackResult(result, f.repository, f.worktree),
  ).rejects.toThrow("The secret scan found 1 secret(s)");
});

test("unpacks a clean file that the pinned trufflehog passes", async () => {
  const f = await fixture();
  const result = await oneFileResult(f, "docs/note.md", "no secret here\n");

  await expect(
    unpackResult(result, f.repository, f.worktree),
  ).resolves.toEqual({
    digest: sha(`${ticket}\n${f.base}\ndocs/note.md\u0000100644\u0000${sha("no secret here\n")}\n`),
    files: 1,
  });
});
