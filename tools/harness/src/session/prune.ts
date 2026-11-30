import { mainRoot, nodeLinks, type CommandContext } from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import { classifyWorktrees, type WorktreeVerdict } from "./close-worktree.js";
import { describeFailure } from "./describe-failure.js";
import { FAILED, fail } from "./output.js";
import { parseWorktreeList, type WorktreeEntry } from "./worktree-list.js";

/** One printed line for an entry: the path it would remove, or the reason the classifier kept it. */
function lineFor(entry: WorktreeEntry, verdict: WorktreeVerdict): string {
  return verdict.verdict === "would remove"
    ? `would remove ${entry.path}`
    : `kept: ${verdict.reason}`;
}

/** One worktree in the --json output: its path, its branch when it has one, and its verdict. */
type JsonWorktree = { path: string; branch?: string } & (
  { verdict: "would remove" } | { verdict: "kept"; reason: string }
);

function jsonWorktree(
  entry: WorktreeEntry,
  verdict: WorktreeVerdict,
): JsonWorktree {
  const named =
    entry.branch === undefined
      ? { path: entry.path }
      : { path: entry.path, branch: entry.branch };
  return verdict.verdict === "would remove"
    ? { ...named, verdict: "would remove" }
    : { ...named, verdict: "kept", reason: verdict.reason };
}

/**
 * `session prune`: lists each git worktree with the verdict a prune would give it, in git's order, then
 * the count of each. The verdicts come from the classifier (#2783, #2784); this command adds no rule of its
 * own and removes nothing. With --json it prints one object, the shape #2794 extends with removals.
 */
export async function prune({ json, deps }: CommandContext): Promise<number> {
  const main = await mainRoot(deps);
  if (main === undefined) {
    return fail(
      deps,
      json,
      FAILED,
      "Cannot find the main checkout to prune. Run inside the repository or set KORE_ROOT to its root.",
    );
  }
  const listed = await deps.runner.run(
    "git",
    ["worktree", "list", "--porcelain"],
    { cwd: main },
  );
  if (listed.code !== 0) {
    return fail(
      deps,
      json,
      FAILED,
      `git worktree list failed: ${describeFailure(listed)}. Run \`git worktree list --porcelain\` in ${main} to see the cause, then rerun \`harness session prune\`.`,
    );
  }
  const entries = parseWorktreeList(listed.stdout);
  const verdicts = await classifyWorktrees(
    deps.runner,
    entries,
    main,
    terminalsFor(deps),
    nodeLinks,
  );
  if (json) {
    const worktrees = entries.flatMap((entry, index) => {
      const verdict = verdicts[index];
      return verdict === undefined ? [] : [jsonWorktree(entry, verdict)];
    });
    deps.stdout(
      `${JSON.stringify({ apply: false, worktrees, removals: [] })}\n`,
    );
    return 0;
  }
  let removable = 0;
  entries.forEach((entry, index) => {
    const verdict = verdicts[index];
    if (verdict === undefined) {
      return;
    }
    if (verdict.verdict === "would remove") {
      removable += 1;
    }
    deps.stdout(`${lineFor(entry, verdict)}\n`);
  });
  deps.stdout(
    `${removable} would remove, ${verdicts.length - removable} kept. Nothing was changed.\n`,
  );
  return 0;
}
