import { withoutGitEnv } from "./main-root.js";
import type { Runner } from "./runner.js";

export interface ForeignCheckout {
  worktree: string;
  checkout: string;
}

export interface GitDeps {
  runner: Runner;
  env: Readonly<Record<string, string | undefined>>;
}

interface Location {
  top: string;
  gitDir: string;
  common: string;
}

async function git(
  deps: GitDeps,
  cwd: string,
  args: readonly string[],
): Promise<string | undefined> {
  const result = await deps.runner.run("git", args, {
    cwd,
    env: withoutGitEnv(deps.env),
  });
  const answer = result.stdout.trim();
  return result.code === 0 && answer !== "" ? answer : undefined;
}

async function locate(
  deps: GitDeps,
  path: string,
): Promise<Location | undefined> {
  const [top, gitDir, common] = await Promise.all([
    git(deps, path, ["rev-parse", "--show-toplevel"]),
    git(deps, path, ["rev-parse", "--path-format=absolute", "--git-dir"]),
    git(deps, path, [
      "rev-parse",
      "--path-format=absolute",
      "--git-common-dir",
    ]),
  ]);
  if (top === undefined || gitDir === undefined || common === undefined) {
    return undefined;
  }
  return { top, gitDir, common };
}

export async function foreignCheckout(
  deps: GitDeps,
  cwd: string,
  root: string,
): Promise<ForeignCheckout | undefined> {
  const here = await locate(deps, cwd);
  if (here === undefined || here.gitDir === here.common) {
    return undefined;
  }
  const there = await locate(deps, root);
  if (
    there === undefined ||
    there.common !== here.common ||
    there.top === here.top
  ) {
    return undefined;
  }
  return { worktree: here.top, checkout: there.top };
}
