import { join } from "node:path";
import type { Runner, RunResult } from "../runtime/index.js";
import { GuardJudgeError } from "./guard-judge.js";

export function replayWorktreePath(root: string, name: string): string {
  return join(root, ".claude", "worktrees", name);
}

export function scrubbed(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && !entry[0].startsWith("GIT_"),
    ),
  );
}

function succeeded(result: RunResult, message: string): void {
  if (result.code !== 0) {
    throw new GuardJudgeError(`${message}: ${result.stderr.trim()}`);
  }
}

export async function openReplayWorktree(
  runner: Runner,
  root: string,
  sha: string,
  name: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<string> {
  const path = replayWorktreePath(root, name);
  const clean = scrubbed(env);
  const harness = join(path, "tools", "harness");
  succeeded(
    await runner.run("git", ["worktree", "add", "--detach", path, sha], {
      cwd: root,
      env: clean,
    }),
    `could not check out ${sha} for the replay`,
  );
  try {
    succeeded(
      await runner.run("mkdir", ["-p", join(path, "skills", "bin")], {
        cwd: root,
        env: clean,
      }),
      "could not prepare the replay worktree",
    );
    succeeded(
      await runner.run(
        "ln",
        [
          "-s",
          join(root, "tools", "harness", "node_modules"),
          join(harness, "node_modules"),
        ],
        { cwd: root, env: clean },
      ),
      "could not link the harness's dependencies into the replay worktree (run npm ci in tools/harness)",
    );
    succeeded(
      await runner.run(process.execPath, ["build.mjs"], {
        cwd: harness,
        env: clean,
      }),
      `the guard at ${sha} did not build`,
    );
  } catch (error) {
    await closeReplayWorktree(runner, root, path, env).catch(() => undefined);
    throw error;
  }
  return path;
}

export async function closeReplayWorktree(
  runner: Runner,
  root: string,
  path: string,
  env: Readonly<Record<string, string | undefined>>,
): Promise<void> {
  const clean = scrubbed(env);
  const removed = await runner.run(
    "git",
    ["worktree", "remove", "--force", path],
    { cwd: root, env: clean },
  );
  if (removed.code !== 0) {
    throw new GuardJudgeError(
      `could not remove the replay worktree ${path}: ${removed.stderr.trim()}; remove it with git worktree remove --force`,
    );
  }
  await runner.run("git", ["worktree", "prune"], { cwd: root, env: clean });
}
