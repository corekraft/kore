import {
  execFileSync,
  type SpawnSyncReturns,
  spawnSync,
} from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import {
  type FailedTest,
  type GroupChange,
  orderSuspects,
} from "./suspects.js";

export type FindChangeResult =
  | {
      readonly found: true;
      readonly cause: GroupChange;
    }
  | {
      readonly found: false;
      readonly reason: string;
    };

export interface WorktreeHost {
  clearLeftover(path: string): void;
  addWorktree(sha: string, path: string): void;
  removeWorktree(path: string): void;
  runTest(path: string, command: readonly string[]): boolean;
}

export function findChange(
  groupOldestFirst: readonly GroupChange[],
  failed: FailedTest,
  passesAt: (sha: string) => boolean,
): FindChangeResult {
  if (groupOldestFirst.length === 0) {
    throw new Error(
      "The group names no change. Pass the changes of the group, oldest first, each with the files it changes.",
    );
  }
  const passing = new Map<string, boolean>();
  for (const suspect of orderSuspects(groupOldestFirst, failed)) {
    passing.set(suspect.sha, passesAt(suspect.sha));
  }
  const passes = (change: GroupChange) => passing.get(change.sha) === true;

  for (let index = 1; index < groupOldestFirst.length; index++) {
    const change = groupOldestFirst[index];
    const before = groupOldestFirst[index - 1];
    if (change !== undefined && before !== undefined) {
      if (!passes(change) && passes(before)) {
        return { found: true, cause: change };
      }
    }
  }

  const oldest = groupOldestFirst[0];
  if (oldest !== undefined && !passes(oldest)) {
    return {
      found: false,
      reason: `The failed test already fails at the oldest change of the group, \`${oldest.sha}\`, so its cause is before the group. Pass a group that starts at an older commit.`,
    };
  }
  return {
    found: false,
    reason:
      "The failed test passes at every change of the group, so no change of the group causes it. Pass a group that ends at a commit where the test fails.",
  };
}

export function worktreeTest(
  host: WorktreeHost,
  scratchRoot: string,
  command: readonly string[],
): (sha: string) => boolean {
  if (command.length === 0) {
    throw new Error(
      "The test command is empty. Pass the command that runs the failed test, such as `mise run test-related <file>`.",
    );
  }
  return (sha) => {
    const path = join(scratchRoot, `suspect-${sha}`);
    host.clearLeftover(path);
    host.addWorktree(sha, path);
    let outcome: { readonly passes: boolean } | { readonly error: unknown };
    try {
      outcome = { passes: host.runTest(path, command) };
    } catch (error) {
      outcome = { error };
    }
    try {
      host.removeWorktree(path);
    } catch (removeError) {
      if (!("error" in outcome)) {
        throw removeError;
      }
    }
    if ("error" in outcome) {
      throw outcome.error;
    }
    return outcome.passes;
  };
}

export function gitWorktreeHost(repoRoot: string): WorktreeHost {
  return {
    clearLeftover(path) {
      spawnSync("git", ["worktree", "remove", "--force", "--force", path], {
        cwd: repoRoot,
        stdio: "ignore",
      });
      try {
        rmSync(path, { recursive: true, force: true });
        execFileSync("git", ["worktree", "prune"], {
          cwd: repoRoot,
          stdio: "pipe",
        });
      } catch (error) {
        throw new Error(
          `Could not clear the leftover worktree at \`${path}\`. ${errorText(error)} Delete \`${path}\` and run \`git worktree prune\` in \`${repoRoot}\`.`,
        );
      }
    },
    addWorktree(sha, path) {
      try {
        execFileSync("git", ["worktree", "add", "--detach", path, sha], {
          cwd: repoRoot,
          stdio: "pipe",
        });
      } catch (error) {
        throw new Error(
          `Could not add a worktree of \`${sha}\` at \`${path}\`. ${errorText(error)} Check that the commit exists in \`${repoRoot}\` and that the path is free.`,
        );
      }
    },
    removeWorktree(path) {
      try {
        execFileSync("git", ["worktree", "remove", "--force", path], {
          cwd: repoRoot,
          stdio: "pipe",
        });
      } catch (error) {
        throw new Error(
          `Could not remove the worktree at \`${path}\`. ${errorText(error)} Remove it with \`git worktree remove --force ${path}\`.`,
        );
      }
    },
    runTest(path, command) {
      const [program = "", ...args] = command;
      const result = spawnSync(program, args, {
        cwd: path,
        encoding: "utf8",
        stdio: "pipe",
      });
      return verdictOf(result, path, command);
    },
  };
}

function verdictOf(
  result: SpawnSyncReturns<string>,
  path: string,
  command: readonly string[],
): boolean {
  const label = command.join(" ");
  if (result.error !== undefined) {
    throw new Error(
      `The test command \`${label}\` could not start in \`${path}\`: ${result.error.message}. Pass a command that runs on this host, such as \`mise run test-related <file>\`.`,
    );
  }
  if (result.status === null) {
    throw new Error(
      `The test command \`${label}\` was stopped by signal ${result.signal ?? "none"} in \`${path}\`. A stopped run is not a red test. Run the group again.`,
    );
  }
  if (result.status === 0) {
    return true;
  }
  if (result.status === 1) {
    return false;
  }
  throw new Error(
    `The test command \`${label}\` exited with ${result.status} in \`${path}\`, which is neither a pass nor a failed test. Fix the command or its setup. Its output: ${outputTail(result)}`,
  );
}

function outputTail(output: {
  readonly stdout?: string | null;
  readonly stderr?: string | null;
}): string {
  const text = `${output.stdout ?? ""}${output.stderr ?? ""}`.trim();
  return text === "" ? "none" : text.slice(-800);
}

function errorText(error: unknown): string {
  if (error instanceof Error && "stderr" in error) {
    return String(error.stderr).trim();
  }
  return error instanceof Error ? error.message : String(error);
}
