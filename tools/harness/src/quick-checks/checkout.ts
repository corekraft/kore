import { JudgeError } from "../judge/index.js";
import {
  quoted,
  rerunOf,
  type Checkout,
  type ChecksContext,
} from "./checks.js";

interface Holding {
  holder?: string;
  stale?: string;
}

const WORKTREE_PREFIX = "worktree ";
const PRUNABLE_PREFIX = "prunable";

function worktreesHolding(porcelain: string, branch: string): Holding {
  const holding: Holding = {};
  for (const block of porcelain.split("\n\n")) {
    const lines = block.split("\n");
    const line = lines.find((text) => text.startsWith(WORKTREE_PREFIX));
    if (line === undefined || !lines.includes(`branch refs/heads/${branch}`)) {
      continue;
    }
    const path = line.slice(WORKTREE_PREFIX.length);
    if (lines.some((text) => text.startsWith(PRUNABLE_PREFIX))) {
      holding.stale ??= path;
    } else {
      return { holder: path };
    }
  }
  return holding;
}

export async function checkoutOf(
  { deps, options }: ChecksContext,
  command: string,
): Promise<Checkout> {
  const head = options["head"];
  if (typeof head !== "string") {
    return { root: await deps.root(), head: undefined };
  }
  const done = await deps.runner.run(
    "git",
    ["worktree", "list", "--porcelain"],
    {
      cwd: await deps.root(),
    },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `git could not list the worktrees: ${done.stderr.trim()}. Run ${quoted("git worktree list")} in this checkout, then rerun ${rerunOf(head, command)}.`,
    );
  }
  const holding = worktreesHolding(done.stdout, head);
  if (holding.holder !== undefined) {
    return { root: holding.holder, head };
  }
  if (holding.stale !== undefined) {
    throw new JudgeError(
      `The worktree at ${holding.stale} lists branch ${quoted(head)}, but it is prunable, so no checkout holds the branch. Run ${quoted(`git worktree remove ${holding.stale}`)} to drop that one stale entry, then ${quoted(`git worktree add <dir> ${head}`)} to check the branch out, then rerun ${rerunOf(head, command)}.`,
    );
  }
  throw new JudgeError(
    `No checkout holds branch ${quoted(head)}, so the quick checks cannot read it. Check it out with ${quoted(`git worktree add <dir> ${head}`)}, then rerun ${rerunOf(head, command)}.`,
  );
}
