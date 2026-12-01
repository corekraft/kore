import type { Links, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { describeFailure } from "./describe-failure.js";
import type { Worktree } from "./worktree.js";
import type { WorktreeEntry } from "./worktree-list.js";
import { checkMergedWorktree, type Stop } from "./close-worktree-check.js";
export { DELETABLE_IGNORED } from "./close-worktree-ignored.js";

/** Whether the worktree and its branch were removed, and what was kept and why when they were not. */
export type Removal =
  { removed: true; message: string } | { removed: false; reason: string };

/** A worktree a prune is about to remove: its path, its branch, and the commit its HEAD is at. */
export interface PrunedWorktree {
  path: string;
  branch: string;
  sha: string;
}

/** What a prune would do with one entry of `git worktree list`: remove it, or keep it and say why. */
export type WorktreeVerdict =
  { verdict: "would remove" } | { verdict: "kept"; reason: string };

const kept = (reason: string): WorktreeVerdict => ({ verdict: "kept", reason });

/** A live hc terminal, with the real path of its cwd. */
interface LiveAt {
  id: string;
  real: string;
}

/**
 * The live hc terminals, or why none can be checked: hc could not list them,
 * or a live terminal's cwd could not be resolved, so it could be at any worktree.
 */
type Live = { terminals: LiveAt[] } | { blind: { cause: string; fix: string } };

/**
 * A path's real path; `"missing"` when it does not exist (ENOENT), which
 * matches nothing; or the failure to resolve it, which keeps what it blocks.
 */
type Resolved = { real: string } | "missing" | { failure: string };

/** A filesystem error: an Error that carries a string errno code. */
const isFilesystemError = (error: unknown): error is Error & { code: string } =>
  error instanceof Error && "code" in error && typeof error.code === "string";

/** Resolves `path`; any rejection that is not a filesystem error is a bug, so it is rethrown. */
async function resolvedOf(links: Links, path: string): Promise<Resolved> {
  try {
    return { real: await links.realpath(path) };
  } catch (error) {
    if (!isFilesystemError(error)) {
      throw error;
    }
    return error.code === "ENOENT" ? "missing" : { failure: error.message };
  }
}

/** Every live hc terminal with its cwd's real path, from one unfiltered list; or why the list cannot be checked. */
async function liveTerminals(
  terminals: Pick<Terminals, "list">,
  links: Links,
): Promise<Live> {
  const listed = await terminals.list();
  if ("error" in listed) {
    return {
      blind: {
        cause: `could not list the hc terminals: ${listed.error.message}.`,
        fix: listed.error.hint ?? "Fix hc (for example with `hc --version`).",
      },
    };
  }
  const running = listed.filter((terminal) => terminal.state === "live");
  const resolved = await Promise.all(
    running.map(async (terminal) => ({
      id: terminal.id,
      resolved: await resolvedOf(links, terminal.cwd),
    })),
  );
  const found: LiveAt[] = [];
  for (const { id, resolved: at } of resolved) {
    if (at === "missing") {
      continue;
    }
    if ("failure" in at) {
      return {
        blind: {
          cause: `could not resolve the cwd of hc terminal ${id}: ${at.failure}.`,
          fix: "Fix that terminal's cwd or its permissions.",
        },
      };
    }
    found.push({ id, real: at.real });
  }
  return { terminals: found };
}

/** The id of the live terminal whose cwd is `real` or inside it, by real path; undefined when none is. */
function liveTerminalAt(
  real: string,
  live: readonly LiveAt[],
): string | undefined {
  return live.find(
    (terminal) =>
      terminal.real === real || terminal.real.startsWith(`${real}/`),
  )?.id;
}

/** One entry's verdict: only an in-folder branch can be removed, and only when no live terminal is at it and its merge check is mergeable. */
async function classifyWorktree(
  runner: Runner,
  entry: WorktreeEntry,
  mainRoot: string,
  live: Live,
  links: Links,
): Promise<WorktreeVerdict> {
  const folder = `${mainRoot}/.claude/worktrees/`;
  if (entry.path === mainRoot) {
    return kept(
      `${entry.path} is the main checkout, which a prune never removes.`,
    );
  }
  if (!entry.path.startsWith(folder)) {
    return kept(
      `${entry.path} is outside ${folder}, so it is not an agent worktree.`,
    );
  }
  if (entry.detached) {
    return kept(
      `${entry.path} is detached, so no merged PR can name its branch.`,
    );
  }
  if (entry.branch === undefined) {
    return kept(`${entry.path} has no branch, so no merged PR can name it.`);
  }
  if ("blind" in live) {
    return kept(
      `${entry.path} cannot be checked for a live hc terminal: ${live.blind.cause} ${live.blind.fix}`,
    );
  }
  const at = await resolvedOf(links, entry.path);
  if (typeof at === "object" && "failure" in at) {
    return kept(
      `${entry.path} cannot be checked for a live hc terminal: its path could not be resolved: ${at.failure}. Fix the worktree at ${entry.path} or its permissions.`,
    );
  }
  const liveId =
    typeof at === "object"
      ? liveTerminalAt(at.real, live.terminals)
      : undefined;
  if (liveId !== undefined) {
    return kept(
      `${entry.path} has a live hc terminal ${liveId} at it, so a prune keeps it.`,
    );
  }
  const check = await checkMergedWorktree(
    runner,
    { path: entry.path, branch: entry.branch },
    mainRoot,
  );
  return "mergeable" in check
    ? { verdict: "would remove" }
    : kept(`${check.cause} ${check.fix}`);
}

/**
 * Classifies each `git worktree list` entry, in order, for a prune: an agent
 * worktree under `<mainRoot>/.claude/worktrees/` is "would remove" when no live
 * hc terminal is at it and its merge check is mergeable, else kept with that
 * check's cause and fix. A worktree that a live hc terminal is at, or inside,
 * by real path, is kept with that terminal's id. A missing path (ENOENT)
 * matches nothing; any other realpath failure keeps what it blocks, and if hc
 * cannot list its terminals, or a live terminal's cwd cannot be resolved, each
 * agent worktree is kept, since none can be checked. The main checkout, detached or
 * branchless entries and paths outside the folder are kept with a reason. It
 * only reads: it runs no `git worktree remove` and no `git branch -D`.
 */
export async function classifyWorktrees(
  runner: Runner,
  entries: readonly WorktreeEntry[],
  mainRoot: string,
  terminals: Pick<Terminals, "list">,
  links: Links,
): Promise<WorktreeVerdict[]> {
  const live = await liveTerminals(terminals, links);
  const verdicts: WorktreeVerdict[] = [];
  for (const entry of entries) {
    verdicts.push(await classifyWorktree(runner, entry, mainRoot, live, links));
  }
  return verdicts;
}

/**
 * Removes a session's worktree and deletes its branch, only when
 * `checkMergedWorktree` finds it mergeable. Once the checks pass, `record`
 * writes the worktree.pruned event (path, branch, HEAD sha) before anything is
 * removed; a failed write keeps both. The worktree goes without force; the
 * branch is force-deleted only after those checks, because squash merges
 * make the safe delete refuse every merged branch. A refusal names its cause
 * and the fix, and ends by naming `rerun`, the command that retries it.
 */
export async function removeMergedWorktree(
  runner: Runner,
  worktree: Worktree,
  cwd: string,
  rerun: string,
  record: (pruned: PrunedWorktree) => Promise<string | undefined>,
): Promise<Removal> {
  const { path, branch } = worktree;
  const then = `Then rerun \`${rerun}\`.`;
  const refuse = ({ cause, fix }: Stop): Removal => ({
    removed: false,
    reason: `${cause} Kept worktree ${path} and branch ${branch}. ${fix} ${then}`,
  });
  const check = await checkMergedWorktree(runner, worktree, cwd);
  if (!("mergeable" in check)) {
    return refuse(check);
  }
  const written = await record({ path, branch, sha: check.mergeable });
  if (written !== undefined) {
    return refuse({
      cause: `could not record worktree.pruned for ${path}: ${written}.`,
      fix: "Fix the ledger write that failed.",
    });
  }
  const removed = await runner.run("git", ["worktree", "remove", path], {
    cwd,
  });
  if (removed.code !== 0) {
    return refuse({
      cause: `git worktree remove ${path} failed: ${describeFailure(removed)}.`,
      fix: "Clear what blocks it, such as a locked or ignored file.",
    });
  }
  const deleted = await runner.run("git", ["branch", "-D", branch], { cwd });
  if (deleted.code !== 0) {
    return {
      removed: false,
      reason: `Removed worktree ${path}, but git branch -D ${branch} failed: ${describeFailure(deleted)}. Finish by hand with \`git branch -D ${branch}\`.`,
    };
  }
  return {
    removed: true,
    message: `Removed worktree ${path} and deleted branch ${branch}.`,
  };
}
