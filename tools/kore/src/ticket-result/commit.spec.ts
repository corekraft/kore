import { lstat, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { commitResult } from "./commit.js";
import {
  COMMIT,
  FakeGit,
  resultOf,
  type Entry,
} from "./ticket-result.fixtures.js";
import { unpackResult } from "./unpack.js";

const MESSAGE = "docs: add a note";
const FILES: Entry[] = [{ path: "docs/x.md", text: "hello\n" }];
const KEEP: Entry = { path: "docs/keep.md", text: "keep\n" };

let root = "";
let worktree = "";
let repository = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "commit-"));
  worktree = join(root, "worktree");
  repository = join(root, "repository");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function resultFile(files: Entry[]): Promise<string> {
  const file = join(root, "result.json");
  await writeFile(file, JSON.stringify(resultOf(files)));
  return file;
}

async function unpacked(git: FakeGit): Promise<string> {
  const { digest } = await unpackResult(
    await resultFile(FILES),
    repository,
    worktree,
    git,
  );
  return digest;
}

const commitFiles = async (digest: string, git: FakeGit, message = MESSAGE) =>
  commitResult(await resultFile(FILES), worktree, digest, message, git);

const gitCalls = (git: FakeGit, subcommand: string): string[][] =>
  git.calls.filter((call) => call[3] === subcommand);

test("commits the named files with git commit, so the commit hooks run, and returns the commit", async () => {
  const git = new FakeGit([KEEP]);
  const digest = await unpacked(git);
  await expect(commitFiles(digest, git)).resolves.toBe(COMMIT);
  expect(gitCalls(git, "add")[0]?.at(-1)).toBe("docs/x.md");
  expect(gitCalls(git, "commit")).toEqual([
    ["git", "-C", worktree, "commit", "--message", MESSAGE],
  ]);
  expect(git.calls.flat()).not.toContain("--no-verify");
});

test("keeps the worktree and names the next step when a commit hook refuses the message", async () => {
  const git = new FakeGit([KEEP]);
  const digest = await unpacked(git);
  git.commitError = "commit-msg hook refused: subject must be lowercase";
  await expect(commitFiles(digest, git)).rejects.toThrow(/worktree is kept/);
  await expect(commitFiles(digest, git)).rejects.toThrow(/must be lowercase/);
  await expect(lstat(join(worktree, "docs/x.md"))).resolves.toBeDefined();
  expect(git.calls.flat()).not.toContain("remove");
});

test("refuses a digest argument that differs from the result, and an empty message", async () => {
  const git = new FakeGit();
  const digest = await unpacked(git);
  await expect(commitFiles("0".repeat(64), git)).rejects.toThrow(
    /digest argument does not match/,
  );
  await expect(commitFiles(digest, git, "  ")).rejects.toThrow(
    /message is empty/,
  );
  expect(gitCalls(git, "commit")).toEqual([]);
});

test("refuses a worktree whose HEAD is not the base of the result", async () => {
  const git = new FakeGit();
  const digest = await unpacked(git);
  git.committed = true;
  await expect(commitFiles(digest, git)).rejects.toThrow(
    /HEAD is not the base/,
  );
  expect(gitCalls(git, "commit")).toEqual([]);
});

test.each([
  [
    "changed",
    (_git: FakeGit) => writeFile(join(worktree, "docs/x.md"), "changed"),
    /differs from the result/,
  ],
  [
    "missing",
    (_git: FakeGit) => rm(join(worktree, "docs/x.md")),
    /missing from the worktree/,
  ],
  [
    "not named",
    async (git: FakeGit) => {
      git.status = " M docs/keep.md\0";
      return Promise.resolve();
    },
    /does not name/,
  ],
])(
  "refuses a worktree with a file that is %s, and commits nothing",
  async (_label, change, message) => {
    const git = new FakeGit([KEEP]);
    const digest = await unpacked(git);
    await change(git);
    await expect(commitFiles(digest, git)).rejects.toThrow(message);
    expect(gitCalls(git, "commit")).toEqual([]);
  },
);
