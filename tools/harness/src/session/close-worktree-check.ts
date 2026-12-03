import type { Runner } from "../runtime/index.js";
import { describeFailure } from "./describe-failure.js";
import { ignoredStop } from "./close-worktree-ignored.js";
import type { Worktree } from "./worktree.js";

export interface Stop {
  cause: string;
  fix: string;
}

export interface Mergeable {
  mergeable: string;
}

type Merged = { heads: string[] } | Stop;

const isPull = (value: unknown): value is { headRefOid: string } =>
  typeof value === "object" &&
  value !== null &&
  "headRefOid" in value &&
  typeof value.headRefOid === "string";

async function mergedHeads(
  runner: Runner,
  branch: string,
  cwd: string,
): Promise<Merged> {
  const pulls = await runner.run(
    "gh",
    [
      "pr",
      "list",
      "--head",
      branch,
      "--state",
      "merged",
      "--json",
      "number,headRefOid",
    ],
    { cwd },
  );
  const unreadable = {
    cause: `could not read gh's answer about ${branch}.`,
    fix: "Fix gh (for example with `gh auth status`).",
  };
  if (pulls.code !== 0) {
    return {
      cause: `could not check whether ${branch} is merged: ${describeFailure(pulls)}.`,
      fix: "Fix gh (for example with `gh auth status`).",
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(pulls.stdout);
  } catch {
    return unreadable;
  }
  if (!Array.isArray(parsed) || !(parsed as unknown[]).every(isPull)) {
    return unreadable;
  }
  return {
    heads: (parsed as { headRefOid: string }[]).map((pr) => pr.headRefOid),
  };
}

async function worktreeHead(
  runner: Runner,
  path: string,
): Promise<{ sha: string } | Stop> {
  const head = await runner.run("git", ["rev-parse", "HEAD"], { cwd: path });
  return head.code === 0
    ? { sha: head.stdout.trim() }
    : {
        cause: `could not read the HEAD of worktree ${path}: ${describeFailure(head)}.`,
        fix: `Fix the worktree at ${path}.`,
      };
}

async function dirtyStop(
  runner: Runner,
  path: string,
): Promise<Stop | undefined> {
  const status = await runner.run(
    "git",
    ["status", "--porcelain", "--ignored"],
    { cwd: path },
  );
  if (status.code !== 0) {
    return {
      cause: `could not read worktree ${path}: ${describeFailure(status)}.`,
      fix: `Fix the worktree at ${path}.`,
    };
  }
  const lines = status.stdout.split("\n").filter((line) => line !== "");
  if (lines.some((line) => !line.startsWith("!! "))) {
    return {
      cause: `worktree ${path} has uncommitted or untracked changes.`,
      fix: "Commit, stash or delete them.",
    };
  }
  return ignoredStop(runner, path, lines);
}

export async function checkMergedWorktree(
  runner: Runner,
  worktree: Worktree,
  cwd: string,
): Promise<Stop | Mergeable> {
  const { path, branch } = worktree;
  const merged = await mergedHeads(runner, branch, cwd);
  if (!("heads" in merged)) {
    return merged;
  }
  if (merged.heads.length === 0) {
    return {
      cause: `branch ${branch} is unmerged: no merged PR has it as its head.`,
      fix: "Merge its PR.",
    };
  }
  const head = await worktreeHead(runner, path);
  if (!("sha" in head)) {
    return head;
  }
  if (!merged.heads.includes(head.sha)) {
    return {
      cause: `worktree ${path} is at ${head.sha}, but the merged PR's head is ${merged.heads.join(", ")}: commits were added after the merge.`,
      fix: "Merge the newer commits.",
    };
  }
  return (await dirtyStop(runner, path)) ?? { mergeable: head.sha };
}
