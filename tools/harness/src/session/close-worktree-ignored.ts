import type { Runner } from "../runtime/index.js";
import { describeFailure } from "./describe-failure.js";

/** A refusal: what stopped the removal, and what the person does next. */
interface Refusal {
  cause: string;
  fix: string;
}

/**
 * The ignored paths a removal may delete, as `git status --porcelain --ignored`
 * prints them: a directory named `node_modules` or `dist` at any depth, and the
 * harness build's outputs in `skills/bin`. Any other ignored path keeps the
 * worktree. Each rule tests a path or a file under one.
 */
export const DELETABLE_IGNORED: readonly RegExp[] = [
  /(^|\/)(node_modules|dist)\//,
  /^skills\/bin\/(harness|hook-client)\.mjs$/,
  /^skills\/bin\/(harness|hook-client)\.mjs\.\d+\.tmp$/,
];

const deletable = (path: string): boolean =>
  DELETABLE_IGNORED.some((rule) => rule.test(path));

const linesOf = (stdout: string): string[] =>
  stdout.split("\n").filter((line) => line !== "");

/**
 * The paths under one ignored entry of the worktree's status: the entry itself
 * for a file or a deletable directory, else every file under the directory,
 * since git collapses a tree that is all ignored into its top entry. Or the
 * failure to list them.
 */
async function pathsUnder(
  runner: Runner,
  path: string,
  entry: string,
): Promise<string[] | Refusal> {
  if (deletable(entry) || !entry.endsWith("/")) {
    return [entry];
  }
  const dir = entry.slice(0, -1);
  const listed = await runner.run(
    "git",
    ["status", "--porcelain", "--ignored", "-uall", "--", dir],
    { cwd: path },
  );
  if (listed.code !== 0) {
    return {
      cause: `could not list the ignored files of ${dir} in worktree ${path}: ${describeFailure(listed)}.`,
      fix: `Fix the worktree at ${path}.`,
    };
  }
  const files = linesOf(listed.stdout).map((line) => line.slice(3));
  return files.length === 0 ? [entry] : files;
}

/**
 * The refusal for the first ignored path of a worktree that is not on
 * `DELETABLE_IGNORED`, given the lines of its status that start with `!! `;
 * undefined when every ignored path is deletable.
 */
export async function ignoredStop(
  runner: Runner,
  path: string,
  statusLines: readonly string[],
): Promise<Refusal | undefined> {
  for (const line of statusLines) {
    const paths = await pathsUnder(runner, path, line.slice(3));
    if (!Array.isArray(paths)) {
      return paths;
    }
    const first = paths.find((file) => !deletable(file));
    if (first !== undefined) {
      return {
        cause: `worktree ${path} holds ignored file ${first}, which is not deletable.`,
        fix: "Delete it or move it out of the worktree.",
      };
    }
  }
  return undefined;
}
