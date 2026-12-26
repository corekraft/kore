import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  BASE,
  FakeGit,
  digestOf,
  resultOf,
  type Entry,
} from "./ticket-result.fixtures.js";
import { unpackResult } from "./unpack.js";

let root = "";
let worktree = "";
let repository = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "unpack-"));
  worktree = join(root, "worktree");
  repository = join(root, "repository");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function resultFile(body: unknown): Promise<string> {
  const file = join(root, "result.json");
  await writeFile(file, JSON.stringify(body));
  return file;
}

const unpackFiles = async (files: Entry[], git = new FakeGit()) =>
  unpackResult(await resultFile(resultOf(files)), repository, worktree, git);

const worktreeRemove = () => [
  "git",
  "-C",
  repository,
  "worktree",
  "remove",
  "--force",
  worktree,
];

test("writes the listed files, keeps the other files of base, and returns the digest and count only", async () => {
  const files = [{ path: "docs/x.md", text: "hello\n" }];
  const git = new FakeGit([{ path: "docs/other.md", text: "keep\n" }]);
  await expect(unpackFiles(files, git)).resolves.toEqual({
    digest: digestOf(files),
    files: 1,
  });
  expect(await readFile(join(worktree, "docs/x.md"), "utf8")).toBe("hello\n");
  expect(await readFile(join(worktree, "docs/other.md"), "utf8")).toBe(
    "keep\n",
  );
});

test("removes a file of base that the result deletes", async () => {
  const git = new FakeGit([{ path: "docs/old.md", text: "old\n" }]);
  await unpackFiles([{ path: "docs/old.md", deleted: true }], git);
  await expect(lstat(join(worktree, "docs/old.md"))).rejects.toThrow();
});

test("refuses the deletion of a file that base does not hold, and removes the worktree it added", async () => {
  const git = new FakeGit();
  await expect(
    unpackFiles([{ path: "docs/gone.md", deleted: true }], git),
  ).rejects.toThrow(/base does not hold/);
  expect(git.calls.at(-1)).toEqual(worktreeRemove());
});

test("adds the worktree with a normal git worktree add on base", async () => {
  const git = new FakeGit();
  await unpackFiles([{ path: "docs/x.md", text: "x" }], git);
  expect(git.calls[0]).toEqual([
    "git",
    "-C",
    repository,
    "worktree",
    "add",
    "--detach",
    worktree,
    BASE,
  ]);
});

test("refuses a result that fails the checks, and adds no worktree", async () => {
  const git = new FakeGit();
  await expect(
    unpackFiles([{ path: "notes/x.md", text: "x" }], git),
  ).rejects.toThrow(/below docs\//);
  expect(git.calls).toEqual([]);
});

test("refuses a symbolic link on the way to a file, and removes the worktree it added", async () => {
  const git = new FakeGit([], { "docs/linked": "/elsewhere" });
  await expect(
    unpackFiles([{ path: "docs/linked/x.md", text: "x" }], git),
  ).rejects.toThrow(/symbolic link/);
  expect(git.calls.at(-1)).toEqual(worktreeRemove());
});

test("refuses a secret that the scan finds, and removes the worktree it added", async () => {
  const git = new FakeGit();
  git.scan = '{"DetectorName":"AWS"}\n';
  await expect(
    unpackFiles([{ path: "docs/x.md", text: "x" }], git),
  ).rejects.toThrow(/secret scan found 1 secret/);
  expect(git.calls.at(-1)).toEqual(worktreeRemove());
});

test("refuses when the secret scan cannot run, says how to install it, and removes the worktree", async () => {
  const git = new FakeGit();
  git.scanFails = true;
  await expect(
    unpackFiles([{ path: "docs/x.md", text: "x" }], git),
  ).rejects.toThrow(/mise install/);
  expect(git.calls.at(-1)).toEqual(worktreeRemove());
});
