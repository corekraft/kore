import {
  mainRoot,
  nodeLinks,
  type CliDeps,
  type CommandContext,
} from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import { recordPrunedWorktree } from "./close-hc-command.js";
import {
  classifyWorktrees,
  removeMergedWorktree,
  type Removal,
  type WorktreeVerdict,
} from "./close-worktree.js";
import { describeFailure } from "./describe-failure.js";
import { FAILED, fail, USAGE_ERROR } from "./output.js";
import { parseWorktreeList, type WorktreeEntry } from "./worktree-list.js";

/** The command a refused --apply names to retry: the prune itself, with --apply, or with the one worktree's name. */
function rerunFor(name: string | undefined): string {
  return name === undefined
    ? "harness session prune --apply"
    : `harness session prune ${name} --apply`;
}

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
 * What --apply does with one entry: a kept entry stays with its reason; a would-remove
 * candidate goes through removeMergedWorktree, which checks the merge again and records
 * worktree.pruned before it removes anything.
 */
async function applyTo(
  deps: CliDeps,
  entry: WorktreeEntry,
  verdict: WorktreeVerdict,
  main: string,
  rerun: string,
): Promise<Removal> {
  if (verdict.verdict === "kept") {
    return { removed: false, reason: verdict.reason };
  }
  if (entry.branch === undefined) {
    return {
      removed: false,
      reason: `${entry.path} has no branch, so a prune cannot delete it.`,
    };
  }
  return removeMergedWorktree(
    deps.runner,
    { path: entry.path, branch: entry.branch },
    main,
    rerun,
    (pruned) => recordPrunedWorktree(deps, pruned),
  );
}

/** `session prune` without --apply: prints each entry's verdict in git's order, then the count of each, and changes nothing. */
function listAndPrint(
  deps: CliDeps,
  entries: readonly WorktreeEntry[],
  verdicts: readonly WorktreeVerdict[],
): number {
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

/** One entry --apply went through: its path, its verdict, and what applyTo returned for it. */
interface Applied {
  entry: WorktreeEntry;
  verdict: WorktreeVerdict;
  outcome: Removal;
}

/** Where a prune runs: the main checkout, and the command a refusal names to retry. */
interface Where {
  main: string;
  rerun: string;
}

/** Runs applyTo on each entry in git's order, reporting each row as it finishes, and returns the rows. */
async function applyEach(
  deps: CliDeps,
  entries: readonly WorktreeEntry[],
  verdicts: readonly WorktreeVerdict[],
  where: Where,
  report: (row: Applied) => void = () => undefined,
): Promise<Applied[]> {
  const rows: Applied[] = [];
  for (const [index, entry] of entries.entries()) {
    const verdict = verdicts[index];
    if (verdict === undefined) {
      continue;
    }
    const row: Applied = {
      entry,
      verdict,
      outcome: await applyTo(deps, entry, verdict, where.main, where.rerun),
    };
    rows.push(row);
    report(row);
  }
  return rows;
}

/** One removal in the --json output: the path a would-remove candidate was tried at, and what git did or why it was refused. */
type JsonRemoval = { path: string } & (
  { removed: true; message: string } | { removed: false; reason: string }
);

function jsonRemoval(row: Applied): JsonRemoval {
  return row.outcome.removed
    ? { path: row.entry.path, removed: true, message: row.outcome.message }
    : { path: row.entry.path, removed: false, reason: row.outcome.reason };
}

/** `session prune --apply`: prints each entry's removal or kept reason in git's order, then the count of each. */
async function applyAndPrint(
  deps: CliDeps,
  entries: readonly WorktreeEntry[],
  verdicts: readonly WorktreeVerdict[],
  where: Where,
): Promise<number> {
  let removed = 0;
  await applyEach(deps, entries, verdicts, where, ({ outcome }) => {
    if (outcome.removed) {
      removed += 1;
      deps.stdout(`${outcome.message}\n`);
    } else {
      deps.stdout(`kept: ${outcome.reason}\n`);
    }
  });
  deps.stdout(`${removed} removed, ${verdicts.length - removed} kept.\n`);
  return 0;
}

/**
 * `session prune`: lists each git worktree with the verdict a prune would give it, in git's order, then
 * the count of each. The verdicts come from the classifier (#2783, #2784); this command adds no rule of its
 * own. Without --apply it removes nothing. With --apply it removes each would-remove worktree through
 * removeMergedWorktree (#2793). With --json it prints one object with apply, the worktrees with their verdicts,
 * and one removal per would-remove candidate it tried (#2794); with --apply that is the outcome of each removal.
 */
export async function prune({
  json,
  options,
  operand,
  deps,
}: CommandContext): Promise<number> {
  const apply = options.apply === true;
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
  const all = parseWorktreeList(listed.stdout);
  const entries =
    operand === undefined
      ? all
      : all.filter(
          (entry) => entry.path === `${main}/.claude/worktrees/${operand}`,
        );
  if (operand !== undefined && entries.length === 0) {
    return fail(
      deps,
      json,
      USAGE_ERROR,
      `No worktree named ${operand} under ${main}/.claude/worktrees, so nothing was pruned. Name a worktree folder that harness session prune lists, or run it with no name.`,
    );
  }
  const verdicts = await classifyWorktrees(
    deps.runner,
    entries,
    main,
    terminalsFor(deps),
    nodeLinks,
  );
  const where = { main, rerun: rerunFor(operand) };
  if (json) {
    const rows = apply ? await applyEach(deps, entries, verdicts, where) : [];
    const worktrees = entries.flatMap((entry, index) => {
      const verdict = verdicts[index];
      return verdict === undefined ? [] : [jsonWorktree(entry, verdict)];
    });
    const removals = rows
      .filter((row) => row.verdict.verdict === "would remove")
      .map(jsonRemoval);
    deps.stdout(`${JSON.stringify({ apply, worktrees, removals })}\n`);
    return 0;
  }
  return apply
    ? applyAndPrint(deps, entries, verdicts, where)
    : listAndPrint(deps, entries, verdicts);
}
