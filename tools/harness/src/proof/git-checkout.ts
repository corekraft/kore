// The git calls and detached checkouts a rehearsal makes, under a git environment with no GIT_* variable (plan 18, Step 7).
import { join } from "node:path";
import { ProofError } from "./error.js";
import type { Runner } from "../runtime/index.js";

/** The runner that runs git, and the process environment git is given without its GIT_* variables. */
export interface GitDeps {
  runner: Runner;
  /** The process environment. Its GIT_* variables (a git hook exports them) are never passed to git. */
  env: Readonly<Record<string, string | undefined>>;
}

/** Where kore's build lives under a checkout; a chart's post-renderer runs kore from it. */
export const KORE_DIST = "tools/kore/dist";

/** The environment git runs with: the process's, without any GIT_* variable, which would point git at the real repository. */
function gitEnvOf(env: GitDeps["env"]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

/** Runs git in the repository root under the clean environment. */
export function git(deps: GitDeps, root: string, args: readonly string[]) {
  return deps.runner.run("git", args, { cwd: root, env: gitEnvOf(deps.env) });
}

export async function gitOut(
  deps: GitDeps,
  root: string,
  args: readonly string[],
  what: string,
): Promise<string> {
  const done = await git(deps, root, args);
  if (done.code !== 0) {
    throw new ProofError(
      `Cannot read ${what} (git ${args.join(" ")}): ${done.stderr.trim() || "no output"}. Fix it, then rerun the rehearsal.`,
    );
  }
  return done.stdout.trim();
}

/** Adds a detached checkout of a commit, or names the stale checkout that blocks it. */
export async function checkout(
  deps: GitDeps,
  root: string,
  dir: string,
  commit: string,
  what: string,
): Promise<void> {
  const done = await git(deps, root, [
    "worktree",
    "add",
    "--detach",
    dir,
    commit,
  ]);
  if (done.code !== 0) {
    throw new ProofError(
      `Cannot check out the ${what} ${commit.slice(0, 12)} for the rehearsal: ${done.stderr.trim() || "no output"}. Remove a stale checkout at ${dir} with git worktree remove --force ${dir}, then rerun the rehearsal.`,
    );
  }
  // A chart's post-renderer (kore-patch) runs kore from the checkout's own build, which a fresh checkout lacks. The checkout gets this checkout's build, the one the renders run.
  const link = await deps.runner.run(
    "ln",
    ["-s", join(root, KORE_DIST), join(dir, KORE_DIST)],
    { cwd: root },
  );
  if (link.code !== 0) {
    // The worktree is removed here, so a rerun at the same head is not blocked by it.
    await uncheckout(deps, root, dir);
    throw new ProofError(
      `Cannot link kore's build into the ${what} checkout at ${dir}: ${link.stderr.trim() || "no output"}. The checkout was removed, so rerun the rehearsal once the link can be made.`,
    );
  }
}

export async function uncheckout(
  deps: GitDeps,
  root: string,
  dir: string,
): Promise<void> {
  await git(deps, root, ["worktree", "remove", "--force", dir]);
}
