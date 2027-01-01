import { lstat, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { git } from "./git.js";
import {
  deletedLine,
  digestText,
  readResult,
  writtenLine,
  type Item,
} from "./result-body.js";

export async function commitResult(
  resultFile: string,
  worktree: string,
  digest: string,
  message: string,
  runner: Runner = new ProcessRunner(),
): Promise<string> {
  const { body, digest: expected } = await readResult(resultFile);
  if (digest !== expected) {
    throw new Error(
      "The digest argument does not match the result's digest, so nothing was committed. Pass the digest that kore ticket-result unpack printed.",
    );
  }
  if (message.trim() === "") {
    throw new Error(
      "The commit message is empty, so nothing was committed. Pass --message with the commit subject.",
    );
  }
  const directory = resolve(worktree);
  const lines = await worktreeLines(directory, body.files);
  if (digestText(body.ticket, body.base, lines) !== digest) {
    throw new Error(
      "The worktree does not hold the result, so nothing was committed. Restore the files that unpack wrote, then rerun.",
    );
  }
  const paths = body.files.map((item) => item.path);
  await refuseUnnamed(runner, directory, paths);
  const head = (await git(runner, directory, ["rev-parse", "HEAD"])).trim();
  if (head !== body.base) {
    if (await isResultCommit(runner, directory, body.base, paths)) {
      return head;
    }
    throw new Error(
      "The worktree HEAD is not the base of the result, so nothing was committed. Unpack the result into a new worktree, then commit there.",
    );
  }
  const written = body.files
    .filter((item) => !("deleted" in item))
    .map((item) => item.path);
  const deleted = body.files
    .filter((item) => "deleted" in item)
    .map((item) => item.path);
  if (written.length > 0) {
    await git(runner, directory, ["add", "--all", "--force", "--", ...written]);
  }
  if (deleted.length > 0) {
    await git(runner, directory, [
      "rm",
      "--cached",
      "--force",
      "--ignore-unmatch",
      "--",
      ...deleted,
    ]);
  }
  await commitStaged(runner, directory, message);
  return (await git(runner, directory, ["rev-parse", "HEAD"])).trim();
}

async function commitStaged(
  runner: Runner,
  directory: string,
  message: string,
): Promise<void> {
  try {
    await git(runner, directory, ["commit", "--message", message]);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `git commit did not make the commit, so nothing was committed. The worktree is kept at ${directory}. Fix the reason below, which a commit hook or a missing author identity can give, then rerun kore ticket-result commit with the same arguments. Reason: ${reason}`,
    );
  }
}

async function worktreeLines(
  directory: string,
  items: Item[],
): Promise<string[]> {
  const lines: string[] = [];
  for (const item of items) {
    const target = join(directory, item.path);
    const info = await lstat(target).catch(() => undefined);
    if ("deleted" in item) {
      if (info !== undefined) {
        throw new Error(
          "The worktree still holds a file that the result deletes, so nothing was committed. Remove the file, then rerun.",
        );
      }
      lines.push(deletedLine(item.path));
      continue;
    }
    if (info === undefined) {
      throw new Error(
        "A file that the result names is missing from the worktree, so nothing was committed. Restore it from the result, then rerun.",
      );
    }
    const bytes = info.isFile() ? await readFile(target) : undefined;
    if (bytes === undefined || !bytes.equals(item.content)) {
      throw new Error(
        "A file that the result names differs from the result, so nothing was committed. Restore the file from the result, then rerun.",
      );
    }
    lines.push(writtenLine(item.path, bytes));
  }
  return lines;
}

async function isResultCommit(
  runner: Runner,
  directory: string,
  base: string,
  paths: string[],
): Promise<boolean> {
  let parent: string;
  try {
    parent = (await git(runner, directory, ["rev-parse", "HEAD^"])).trim();
  } catch {
    return false;
  }
  if (parent !== base) {
    return false;
  }
  const changed = (
    await git(runner, directory, [
      "diff",
      "--name-only",
      "--no-renames",
      "-z",
      "HEAD^",
      "HEAD",
    ])
  )
    .split("\0")
    .filter((path) => path !== "")
    .sort();
  if (JSON.stringify(changed) !== JSON.stringify([...paths].sort())) {
    return false;
  }
  try {
    await git(runner, directory, ["diff", "--quiet", "HEAD", "--", ...paths]);
  } catch {
    return false;
  }
  return true;
}

async function refuseUnnamed(
  runner: Runner,
  directory: string,
  paths: string[],
): Promise<void> {
  const status = await git(runner, directory, [
    "status",
    "--porcelain=v1",
    "-z",
    "--untracked-files=all",
    "--no-renames",
  ]);
  for (const entry of status.split("\0")) {
    if (entry !== "" && !paths.includes(entry.slice(3))) {
      throw new Error(
        "The worktree changes a file that the result does not name, so nothing was committed. Revert that change, or name the file in the result, then rerun.",
      );
    }
  }
}
