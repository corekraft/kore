import { lstat, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { CommandError, ProcessRunner, type Runner } from "../runtime/index.js";
import { git } from "./git.js";
import { readResult, type Item, type Written } from "./result-body.js";

const SCANNER_ARGS = [
  "filesystem",
  "--json",
  "--no-update",
  "--no-verification",
  "--no-color",
];

async function checkDirectoryNotExists(directory: string): Promise<void> {
  try {
    const stat = await lstat(directory);
    if (stat.isDirectory()) {
      const entries = await readdir(directory);
      if (entries.length > 0) {
        throw new Error(
          `The folder ${directory} is not empty, so nothing was unpacked. Give a new folder. If ${directory} is left from a stopped unpack, look into it, then remove it with git worktree remove --force ${directory}.`,
        );
      }
      return;
    }
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "ENOENT") {
      return;
    }
    throw error;
  }
}

async function cleanupOnError(
  error: unknown,
  directory: string,
  runner: Runner,
  repository: string,
): Promise<never> {
  let worktreeRemoveFailed = false;
  try {
    await git(runner, repository, ["worktree", "remove", "--force", directory]);
  } catch {
    worktreeRemoveFailed = true;
  }

  if (worktreeRemoveFailed) {
    const baseMessage = error instanceof Error ? error.message : String(error);
    const finalError = new Error(
      `${baseMessage} The worktree stays at ${directory}. Run git worktree remove --force ${directory}.`,
    );
    if (error instanceof Error && error.stack) {
      finalError.stack = error.stack;
    }
    throw finalError;
  }

  throw error;
}

export async function unpackResult(
  resultFile: string,
  repository: string,
  worktree: string,
  runner: Runner = new ProcessRunner(),
): Promise<{ digest: string; files: number }> {
  const { body, digest } = await readResult(resultFile);
  const directory = resolve(worktree);
  await checkDirectoryNotExists(directory);
  await git(runner, repository, [
    "worktree",
    "add",
    "--detach",
    directory,
    body.base,
  ]);
  try {
    for (const [index, item] of body.files.entries()) {
      await refuseUnsafePlace(directory, item, index);
      refuseIgnoreMark(item, index);
    }
    await place(directory, body.files);
    await scanWritten(runner, directory, body.files);
  } catch (error) {
    await cleanupOnError(error, directory, runner, repository);
  }
  return { digest, files: body.files.length };
}

async function refuseUnsafePlace(
  directory: string,
  item: Item,
  index: number,
): Promise<void> {
  let current = directory;
  for (const part of item.path.split("/")) {
    current = join(current, part);
    const info = await lstat(current).catch(() => undefined);
    if (info?.isSymbolicLink()) {
      throw new Error(
        `Refused file ${index + 1}: a symbolic link lies on its path. Remove the link from base, or give the file another path, then rerun.`,
      );
    }
  }
  if ("deleted" in item) {
    const info = await lstat(current).catch(() => undefined);
    if (!info?.isFile()) {
      throw new Error(
        `Refused file ${index + 1}: it deletes a file that base does not hold. Remove the entry, or name a file that base holds.`,
      );
    }
  }
}

const IGNORE_MARK = "trufflehog:ignore";

function refuseIgnoreMark(item: Item, index: number): void {
  if ("content" in item && item.content.includes(IGNORE_MARK)) {
    throw new Error(
      `Written file number ${index + 1} of the result holds an ignore mark, and the scan reads every line of each written file, so the result was not unpacked; remove the mark from the file, make a new result, then rerun kore ticket-result unpack.`,
    );
  }
}

async function place(directory: string, items: Item[]): Promise<void> {
  for (const item of items) {
    const target = join(directory, item.path);
    if ("content" in item) {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, item.content);
    } else {
      await rm(target);
    }
  }
}

async function scanWritten(
  runner: Runner,
  directory: string,
  items: Item[],
): Promise<void> {
  const written = items
    .filter((item): item is Written => "content" in item)
    .map((item) => join(directory, item.path));
  if (written.length === 0) {
    return;
  }
  let stdout: string;
  try {
    ({ stdout } = await runner.run("trufflehog", [
      ...SCANNER_ARGS,
      ...written,
    ]));
  } catch (error) {
    let errorMessage = "";
    const code = (error as { code?: string }).code;
    if (code === "ENOENT") {
      errorMessage =
        "The secret scan did not run, so the result was not unpacked. Run mise install to get the pinned trufflehog, then rerun kore ticket-result unpack.";
    } else if (error instanceof CommandError) {
      errorMessage = `The secret scan did not run with exit code ${error.result.code}, so the result was not unpacked. Rerun kore ticket-result unpack.`;
    } else if (error instanceof Error) {
      errorMessage = `The secret scan did not run with error ${error.name}, so the result was not unpacked. Rerun kore ticket-result unpack.`;
    } else {
      errorMessage =
        "The secret scan did not run, so the result was not unpacked. Rerun kore ticket-result unpack.";
    }
    throw new Error(errorMessage);
  }
  const findings = stdout.split("\n").filter((line) => line.trim() !== "");
  if (findings.length > 0) {
    throw new Error(
      `The secret scan found ${findings.length} secret(s). Do not unpack this result. End the agent sandbox, then end the session in the account settings.`,
    );
  }
}
