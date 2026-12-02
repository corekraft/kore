import type { Runner } from "../runtime/index.js";
import { describeFailure } from "./describe-failure.js";

interface Refusal {
  cause: string;
  fix: string;
}

export const DELETABLE_IGNORED: readonly RegExp[] = [
  /(^|\/)(node_modules|dist)\//,
  /^skills\/bin\/(harness|hook-client)\.mjs$/,
  /^skills\/bin\/(harness|hook-client)\.mjs\.\d+\.tmp$/,
];

const deletable = (path: string): boolean =>
  DELETABLE_IGNORED.some((rule) => rule.test(path));

const linesOf = (stdout: string): string[] =>
  stdout.split("\n").filter((line) => line !== "");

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
