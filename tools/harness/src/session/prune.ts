import {
  mainRoot,
  nodeLinks,
  type CliDeps,
  type CommandContext,
} from "../runtime/index.js";
import { terminalsFor } from "./backend.js";
import {
  classifyWorktrees,
  removeMergedWorktree,
  type Removal,
  type UncheckedVerdict,
  type WorktreeVerdict,
} from "./close-worktree.js";
import { describeFailure } from "./describe-failure.js";
import { FAILED, fail, USAGE_ERROR } from "./output.js";
import { recordPrunedWorktree } from "./prune-record.js";
import { parseWorktreeList, type WorktreeEntry } from "./worktree-list.js";

function commandFor(
  name: string | undefined,
  apply: boolean,
  requireCheck: boolean,
): string {
  const words = ["harness session prune"];
  if (name !== undefined) {
    words.push(name);
  }
  if (apply) {
    words.push("--apply");
  }
  if (requireCheck) {
    words.push("--require-check");
  }
  return words.join(" ");
}

function keptWhenUnchecked(verdict: WorktreeVerdict): WorktreeVerdict {
  return verdict.verdict === "unchecked"
    ? { verdict: "kept", reason: verdict.reason }
    : verdict;
}

function isUnchecked(verdict: WorktreeVerdict): verdict is UncheckedVerdict {
  return verdict.verdict === "unchecked";
}

function lineFor(entry: WorktreeEntry, verdict: WorktreeVerdict): string {
  return verdict.verdict === "would remove"
    ? `would remove ${entry.path}`
    : `kept: ${verdict.reason}`;
}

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

async function applyTo(
  deps: CliDeps,
  entry: WorktreeEntry,
  verdict: WorktreeVerdict,
  main: string,
  rerun: string,
): Promise<Removal> {
  if (verdict.verdict !== "would remove") {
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

interface Applied {
  entry: WorktreeEntry;
  verdict: WorktreeVerdict;
  outcome: Removal;
}

interface Where {
  main: string;
  rerun: string;
}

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

type JsonRemoval = { path: string } & (
  { removed: true; message: string } | { removed: false; reason: string }
);

function jsonRemoval(row: Applied): JsonRemoval {
  return row.outcome.removed
    ? { path: row.entry.path, removed: true, message: row.outcome.message }
    : { path: row.entry.path, removed: false, reason: row.outcome.reason };
}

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

interface Listing {
  json: boolean;
  apply: boolean;
  requireCheck: boolean;
  operand: string | undefined;
  main: string;
  entries: readonly WorktreeEntry[];
}

async function classifyAndPrint(
  deps: CliDeps,
  { json, apply, requireCheck, operand, main, entries }: Listing,
): Promise<number> {
  const found = await classifyWorktrees(
    deps.runner,
    entries,
    main,
    terminalsFor(deps),
    nodeLinks,
  );
  const blocked = found.find(isUnchecked);
  if (requireCheck && blocked !== undefined) {
    return fail(
      deps,
      json,
      FAILED,
      `No worktree could be checked for a live hc terminal, so nothing was pruned. ${blocked.reason} Then rerun \`${commandFor(operand, apply, requireCheck)}\`.`,
    );
  }
  const verdicts = found.map(keptWhenUnchecked);
  const where = {
    main,
    rerun: commandFor(operand, true, requireCheck),
  };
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
  const requireCheck = options["require-check"] === true;
  return classifyAndPrint(deps, {
    json,
    apply,
    requireCheck,
    operand,
    main,
    entries,
  });
}
