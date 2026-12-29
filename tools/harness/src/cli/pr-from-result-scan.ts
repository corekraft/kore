import { join } from "node:path";
import { JudgeError } from "../judge/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import { recordOf } from "./pr-from-result-kore.js";

export const SCANNER_ARGS = [
  "filesystem",
  "--json",
  "--no-update",
  "--no-verification",
  "--no-color",
];

const IGNORE_MARK = "trufflehog:ignore";

const NOT_RUN =
  "The secret scan did not run, so nothing was committed; run mise install to get the pinned trufflehog, then rerun.";

export interface Worktree {
  root: string;
  branch: string;
  worktree: string;
  paths: readonly string[];
}

type Stayed = "secret" | "unscanned";

export async function scanOrDiscard(
  runner: Runner,
  fs: FileSystem,
  target: Worktree,
): Promise<void> {
  const files = target.paths.map((path) => join(target.worktree, path));
  let findings: number;
  try {
    await refuseIgnoreMark(fs, files);
    findings = await scanDiff(runner, target.root, files);
  } catch (error) {
    await discard(runner, fs, target, "unscanned");
    throw error;
  }
  if (findings > 0) {
    await discard(runner, fs, target, "secret");
    const shown = findings === 1 ? "a secret" : `${findings} secrets`;
    throw new JudgeError(
      `The secret scan of the diff found ${shown}, so nothing was committed and no branch was made.`,
    );
  }
}

async function refuseIgnoreMark(
  fs: FileSystem,
  files: readonly string[],
): Promise<void> {
  for (const [index, file] of files.entries()) {
    if ((await fs.readFile(file)).includes(IGNORE_MARK)) {
      throw new JudgeError(
        `Written file number ${index + 1} of the result holds an ignore mark, and the scan reads every line of each written file, so nothing was committed; remove the mark from the file, make a new result, then rerun.`,
      );
    }
  }
}

async function discard(
  runner: Runner,
  fs: FileSystem,
  { root, branch, worktree }: Worktree,
  stayed: Stayed,
): Promise<void> {
  const removed = await runner.run(
    "git",
    ["worktree", "remove", "--force", worktree],
    { cwd: root },
  );
  if (removed.code !== 0) {
    throw new JudgeError(stayedMessage(stayed, worktree));
  }
  const record = recordOf(root, branch);
  if (await fs.exists(record)) {
    await fs.remove(record);
  }
}

function stayedMessage(stayed: Stayed, worktree: string): string {
  const holds = stayed === "secret" ? "holds a secret" : "was not scanned";
  return `The worktree ${worktree} ${holds} and could not be removed, so remove it with git worktree remove --force ${worktree} before anything else.`;
}

async function scanDiff(
  runner: Runner,
  root: string,
  files: readonly string[],
): Promise<number> {
  if (files.length === 0) {
    return 0;
  }
  const done = await runner
    .run("trufflehog", [...SCANNER_ARGS, ...files], { cwd: root })
    .catch(() => undefined);
  if (done === undefined) {
    throw new JudgeError(NOT_RUN);
  }
  if (done.code !== 0) {
    throw new JudgeError(
      `The secret scan did not run with exit code ${done.code}, so nothing was committed; run mise install to get the pinned trufflehog, then rerun.`,
    );
  }
  return done.stdout.split("\n").filter((line) => line.trim() !== "").length;
}
