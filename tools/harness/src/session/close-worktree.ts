import type { Links, Runner } from "../runtime/index.js";
import type { TerminalError, Terminals } from "../terminal/index.js";
import { describeFailure } from "./describe-failure.js";
import type { Worktree } from "./worktree.js";
import type { WorktreeEntry } from "./worktree-list.js";

/** Whether the worktree and its branch were removed, and what was kept and why when they were not. */
export type Removal =
  { removed: true; message: string } | { removed: false; reason: string };

/** A refusal: what stopped the removal, and what the person does next. */
export interface Stop {
  cause: string;
  fix: string;
}

/** The head commits of the merged PRs that have the branch as their head, or why gh could not say. */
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

/** The commit the worktree is at, or why git could not say. */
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

/** Why the worktree holds changes git would lose, or that its status cannot be read; undefined when clean. */
async function dirtyStop(
  runner: Runner,
  path: string,
): Promise<Stop | undefined> {
  const status = await runner.run("git", ["status", "--porcelain"], {
    cwd: path,
  });
  if (status.code !== 0) {
    return {
      cause: `could not read worktree ${path}: ${describeFailure(status)}.`,
      fix: `Fix the worktree at ${path}.`,
    };
  }
  return status.stdout.trim() === ""
    ? undefined
    : {
        cause: `worktree ${path} has uncommitted or untracked changes.`,
        fix: "Commit, stash or delete them.",
      };
}

/**
 * Whether the worktree may be removed: `"mergeable"` when a merged PR has its
 * branch as the head at the worktree's HEAD and the worktree is clean, else the
 * refusal that says why. It only reads; it removes nothing.
 */
export async function checkMergedWorktree(
  runner: Runner,
  worktree: Worktree,
  cwd: string,
): Promise<Stop | "mergeable"> {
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
  return (await dirtyStop(runner, path)) ?? "mergeable";
}

/** What a prune would do with one entry of `git worktree list`: remove it, or keep it and say why. */
export type WorktreeVerdict =
  { verdict: "would remove" } | { verdict: "kept"; reason: string };

const kept = (reason: string): WorktreeVerdict => ({ verdict: "kept", reason });

/** A live hc terminal, with the real path of its cwd; undefined when that path cannot be resolved, which matches nothing. */
interface LiveAt {
  id: string;
  real: string | undefined;
}

/** The live hc terminals, or the failure to list them. */
type Live = { terminals: LiveAt[] } | { error: TerminalError["error"] };

/** The real path of `path`, or undefined when it cannot be resolved. */
async function realOf(links: Links, path: string): Promise<string | undefined> {
  return links.realpath(path).catch(() => undefined);
}

/** Every live hc terminal with its cwd's real path, from one unfiltered list; or the listing's failure. */
async function liveTerminals(
  terminals: Pick<Terminals, "list">,
  links: Links,
): Promise<Live> {
  const listed = await terminals.list();
  if ("error" in listed) {
    return { error: listed.error };
  }
  const running = listed.filter((terminal) => terminal.state === "live");
  return {
    terminals: await Promise.all(
      running.map(async (terminal) => ({
        id: terminal.id,
        real: await realOf(links, terminal.cwd),
      })),
    ),
  };
}

/** The id of the live terminal at `path`, compared by real path; undefined when none is there. */
async function liveTerminalAt(
  path: string,
  live: readonly LiveAt[],
  links: Links,
): Promise<string | undefined> {
  const real = await realOf(links, path);
  return real === undefined
    ? undefined
    : live.find((terminal) => terminal.real === real)?.id;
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
  if ("error" in live) {
    return kept(
      `could not list the hc terminals, so ${entry.path} cannot be checked for a live one: ${live.error.message}. Fix hc (for example with \`hc --version\`).`,
    );
  }
  const liveId = await liveTerminalAt(entry.path, live.terminals, links);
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
  return check === "mergeable"
    ? { verdict: "would remove" }
    : kept(`${check.cause} ${check.fix}`);
}

/**
 * Classifies each `git worktree list` entry, in order, for a prune: an agent
 * worktree under `<mainRoot>/.claude/worktrees/` is "would remove" when no live
 * hc terminal is at it and its merge check is mergeable, else kept with that
 * check's cause and fix. A worktree a live hc terminal is at, by real path, is
 * kept with that terminal's id; if hc cannot list its terminals, each agent
 * worktree is kept, since none can be checked. The main checkout, detached or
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
 * `checkMergedWorktree` finds it mergeable. The worktree goes without force;
 * the branch is force-deleted only after those checks, because squash merges
 * make the safe delete refuse every merged branch. A refusal names its cause
 * and the fix, and ends by naming `rerun`, the command that retries it.
 */
export async function removeMergedWorktree(
  runner: Runner,
  worktree: Worktree,
  cwd: string,
  rerun: string,
): Promise<Removal> {
  const { path, branch } = worktree;
  const then = `Then rerun \`${rerun}\`.`;
  const refuse = ({ cause, fix }: Stop): Removal => ({
    removed: false,
    reason: `${cause} Kept worktree ${path} and branch ${branch}. ${fix} ${then}`,
  });
  const check = await checkMergedWorktree(runner, worktree, cwd);
  if (check !== "mergeable") {
    return refuse(check);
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
