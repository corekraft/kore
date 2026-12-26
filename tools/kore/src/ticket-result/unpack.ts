import { lstat, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { ProcessRunner, type Runner } from "../runtime/index.js";
import { git } from "./git.js";
import { readResult, type Item, type Written } from "./result-body.js";

const SCANNER_ARGS = [
  "filesystem",
  "--json",
  "--no-update",
  "--no-verification",
  "--no-color",
];

export async function unpackResult(
  resultFile: string,
  repository: string,
  worktree: string,
  runner: Runner = new ProcessRunner(),
): Promise<{ digest: string; files: number }> {
  const { body, digest } = await readResult(resultFile);
  const directory = resolve(worktree);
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
    }
    await place(directory, body.files);
    await scanWritten(runner, directory, body.files);
  } catch (error) {
    await git(runner, repository, [
      "worktree",
      "remove",
      "--force",
      directory,
    ]).catch(() => undefined);
    throw error;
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
  } catch {
    throw new Error(
      "The secret scan did not run, so the result was not unpacked. Run mise install to get the pinned trufflehog, then rerun kore ticket-result unpack.",
    );
  }
  const findings = stdout.split("\n").filter((line) => line.trim() !== "");
  if (findings.length > 0) {
    throw new Error(
      `The secret scan found ${findings.length} secret(s), so the result was not unpacked. Remove each secret from the result, then rerun kore ticket-result unpack.`,
    );
  }
}
