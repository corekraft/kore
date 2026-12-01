import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Links, RunResult } from "../runtime/index.js";
import { FakeTerminals, type Terminals } from "../terminal/index.js";
import {
  checkMergedWorktree,
  classifyWorktrees,
  removeMergedWorktree,
} from "./close-worktree.js";
import { describeFailure } from "./describe-failure.js";
import { failed, fakeRunner, ok } from "./close-support.js";
import type { WorktreeEntry } from "./worktree-list.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));

const worktree = { path: "/main/.claude/worktrees/x", branch: "feat/x" };
const MAIN = "/main";
const RERUN = "session close image-trust-writer --remove-worktree";
const THEN = `Then rerun \`${RERUN}\`.`;
const KEPT = "Kept worktree /main/.claude/worktrees/x and branch feat/x.";
const GH = [
  "pr",
  "list",
  "--head",
  "feat/x",
  "--state",
  "merged",
  "--json",
  "number,headRefOid",
];
const REV = ["rev-parse", "HEAD"];
const STATUS = ["status", "--porcelain", "--ignored"];
const REMOVE = ["worktree", "remove", worktree.path];
const DELETE = ["branch", "-D", "feat/x"];
const MERGED_AT = "abc123";
const NOT_DELETABLE = "Delete it or move it out of the worktree.";

/** What each step answers. A test overrides only the step it is about. */
interface Steps {
  gh: Partial<RunResult>;
  head: Partial<RunResult>;
  status: Partial<RunResult>;
  remove: Partial<RunResult>;
  branch: Partial<RunResult>;
}
const SAFE: Steps = {
  gh: ok(`[{"number":12,"headRefOid":"${MERGED_AT}"}]`),
  head: ok(`${MERGED_AT}\n`),
  status: ok(""),
  remove: ok(),
  branch: ok(),
};

/** A fake runner that answers each step from `SAFE`, with the given steps replaced. */
function runnerWith(steps: Partial<Steps> = {}) {
  const all = { ...SAFE, ...steps };
  return fakeRunner((command, args) => {
    if (command === "gh") {
      return all.gh;
    }
    if (args[0] === "rev-parse") {
      return all.head;
    }
    if (args[0] === "status") {
      return all.status;
    }
    if (args[0] === "worktree") {
      return all.remove;
    }
    return all.branch;
  });
}

/** The arguments of each `run` call, in order: the list a test asserts on. */
const argsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => call[1]);

const removeIt = (fake: ReturnType<typeof runnerWith>) =>
  removeMergedWorktree(fake.runner, worktree, MAIN, RERUN);

const checkIt = (fake: ReturnType<typeof runnerWith>) =>
  checkMergedWorktree(fake.runner, worktree, MAIN);

beforeEach(() => {
  vi.mocked(describeFailure).mockReturnValue("git said no");
});

describe("removeMergedWorktree when the branch is merged and the tree is clean", () => {
  it("removes the worktree without force, then force-deletes the branch, and names both", async () => {
    const fake = runnerWith();
    expect(await removeIt(fake)).toEqual({
      removed: true,
      message:
        "Removed worktree /main/.claude/worktrees/x and deleted branch feat/x.",
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS, REMOVE, DELETE]);
  });

  it("runs gh, the removal and the branch delete in the main checkout, and reads the tree from the worktree", async () => {
    const fake = runnerWith();
    await removeIt(fake);
    expect(fake.run.mock.calls.map((call) => call[2])).toEqual([
      { cwd: MAIN },
      { cwd: worktree.path },
      { cwd: worktree.path },
      { cwd: MAIN },
      { cwd: MAIN },
    ]);
  });
});

describe("checkMergedWorktree only reads, and returns what removeMergedWorktree refuses with", () => {
  it("returns mergeable for a merged, clean worktree, and removes nothing", async () => {
    const fake = runnerWith();
    expect(await checkIt(fake)).toBe("mergeable");
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
  });

  it("returns the same cause and fix for uncommitted changes, and removes nothing", async () => {
    const fake = runnerWith({ status: ok(" M src/index.ts\n") });
    expect(await checkIt(fake)).toEqual({
      cause:
        "worktree /main/.claude/worktrees/x has uncommitted or untracked changes.",
      fix: "Commit, stash or delete them.",
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
  });
});

describe("removeMergedWorktree refusals keep both and name the fix and the rerun", () => {
  it("names the branch as unmerged when no merged PR has it as its head", async () => {
    const fake = runnerWith({ gh: ok("[]") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `branch feat/x is unmerged: no merged PR has it as its head. ${KEPT} Merge its PR. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH]);
  });

  it("names the worktree when it has uncommitted changes, and says to commit, stash or delete them", async () => {
    const fake = runnerWith({ status: ok(" M src/index.ts\n") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `worktree /main/.claude/worktrees/x has uncommitted or untracked changes. ${KEPT} Commit, stash or delete them. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
  });

  it("keeps both when gh cannot answer, and says to fix gh", async () => {
    vi.mocked(describeFailure).mockReturnValue("not logged in");
    const fake = runnerWith({ gh: failed("not logged in") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `could not check whether feat/x is merged: not logged in. ${KEPT} Fix gh (for example with \`gh auth status\`). ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH]);
  });

  it("keeps both when gh answers something other than a list of PRs with heads", async () => {
    const fake = runnerWith({ gh: ok('[{"number":12}]') });
    expect((await removeIt(fake)).removed).toBe(false);
    expect(argsOf(fake.run)).toEqual([GH]);
  });

  it("refuses when commits were added after the merge, naming both commits", async () => {
    const fake = runnerWith({ head: ok("def456\n") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `worktree /main/.claude/worktrees/x is at def456, but the merged PR's head is abc123: commits were added after the merge. ${KEPT} Merge the newer commits. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH, REV]);
  });

  it("refuses when the worktree HEAD cannot be read", async () => {
    vi.mocked(describeFailure).mockReturnValue("not a git repository");
    const fake = runnerWith({ head: failed("not a git repository") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `could not read the HEAD of worktree /main/.claude/worktrees/x: not a git repository. ${KEPT} Fix the worktree at /main/.claude/worktrees/x. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH, REV]);
  });

  it("keeps the branch and says what to clear when git cannot remove the worktree", async () => {
    vi.mocked(describeFailure).mockReturnValue("locked");
    const fake = runnerWith({ remove: failed("locked") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `git worktree remove /main/.claude/worktrees/x failed: locked. ${KEPT} Clear what blocks it, such as a locked or ignored file. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS, REMOVE]);
  });

  it("reports that the worktree is gone when the branch cannot be deleted, and says to finish by hand", async () => {
    vi.mocked(describeFailure).mockReturnValue("busy");
    const fake = runnerWith({ branch: failed("busy") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason:
        "Removed worktree /main/.claude/worktrees/x, but git branch -D feat/x failed: busy. Finish by hand with `git branch -D feat/x`.",
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS, REMOVE, DELETE]);
  });
});

describe("removeMergedWorktree keeps a worktree that holds an ignored file not on the deletable list", () => {
  it("names the ignored .env, not uncommitted changes, and removes nothing", async () => {
    const fake = runnerWith({ status: ok("!! .env\n") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `worktree /main/.claude/worktrees/x holds ignored file .env, which is not deletable. ${KEPT} ${NOT_DELETABLE} ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
  });
});

const MAIN_ROOT = "/main";
const AGENT = (name: string) => `${MAIN_ROOT}/.claude/worktrees/${name}`;
const entry = (
  path: string,
  branch?: string,
  detached = false,
): WorktreeEntry => ({
  path,
  ...(branch === undefined ? {} : { branch }),
  detached,
  bare: false,
  locked: false,
  prunable: false,
});
const MAIN_CHECKOUT = entry(MAIN_ROOT, "main");
const IN_FOLDER = entry(AGENT("x"), "feat/x");
const DETACHED = entry(AGENT("d"), undefined, true);
const OLD_SIBLING = entry(`${MAIN_ROOT}/.claude/worktrees-old/x`, "feat/old");
const OUTSIDE = entry("/elsewhere/y", "feat/y");

/** A links fake that resolves no alias: each path is its own real path. */
const NO_ALIASES: Links = { realpath: (path) => Promise.resolve(path) };

const classifyIt = (
  fake: ReturnType<typeof runnerWith>,
  entries: WorktreeEntry[],
  terminals: Pick<Terminals, "list"> = new FakeTerminals(),
  links: Links = NO_ALIASES,
) => classifyWorktrees(fake.runner, entries, MAIN_ROOT, terminals, links);

/** The arguments of the `gh` calls only, in order: the one list the merge check makes. */
const ghArgsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.filter((call) => call[0] === "gh").map((call) => call[1]);

describe("classifyWorktrees lists the merged agent worktrees a prune would remove, mutating nothing", () => {
  it("would remove an in-folder branch whose merge check is mergeable", async () => {
    const fake = runnerWith();
    expect(await classifyIt(fake, [IN_FOLDER])).toEqual([
      { verdict: "would remove" },
    ]);
  });

  it("keeps the main checkout, a detached worktree, the -old sibling and an outside path, each with a reason", async () => {
    const fake = runnerWith();
    const verdicts = await classifyIt(fake, [
      MAIN_CHECKOUT,
      DETACHED,
      OLD_SIBLING,
      OUTSIDE,
    ]);
    expect(verdicts).toEqual([
      {
        verdict: "kept",
        reason: `${MAIN_ROOT} is the main checkout, which a prune never removes.`,
      },
      {
        verdict: "kept",
        reason: `${AGENT("d")} is detached, so no merged PR can name its branch.`,
      },
      {
        verdict: "kept",
        reason: `${MAIN_ROOT}/.claude/worktrees-old/x is outside ${MAIN_ROOT}/.claude/worktrees/, so it is not an agent worktree.`,
      },
      {
        verdict: "kept",
        reason: `/elsewhere/y is outside ${MAIN_ROOT}/.claude/worktrees/, so it is not an agent worktree.`,
      },
    ]);
  });

  it("keeps an in-folder branch whose merge check stops, with the cause and the fix as its reason", async () => {
    const fake = runnerWith({ gh: ok("[]") });
    expect(await classifyIt(fake, [IN_FOLDER])).toEqual([
      {
        verdict: "kept",
        reason:
          "branch feat/x is unmerged: no merged PR has it as its head. Merge its PR.",
      },
    ]);
  });
});

describe("classifyWorktrees asks gh only about the in-folder branch, and mutates nothing", () => {
  it("asks gh only about the one in-folder branch, never about the main checkout, detached, -old or outside entries", async () => {
    const fake = runnerWith();
    await classifyIt(fake, [
      MAIN_CHECKOUT,
      IN_FOLDER,
      DETACHED,
      OLD_SIBLING,
      OUTSIDE,
    ]);
    expect(ghArgsOf(fake.run)).toEqual([GH]);
  });

  it("mutates nothing: no worktree remove or branch delete runs, even for a mergeable entry", async () => {
    const fake = runnerWith();
    await classifyIt(fake, [MAIN_CHECKOUT, IN_FOLDER, DETACHED, OUTSIDE]);
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
    expect(argsOf(fake.run)).not.toContainEqual(REMOVE);
    expect(argsOf(fake.run)).not.toContainEqual(DELETE);
  });

  it("returns one verdict per entry, in the entries' order", async () => {
    const fake = runnerWith({ gh: ok("[]") });
    const verdicts = await classifyIt(fake, [OUTSIDE, IN_FOLDER, DETACHED]);
    expect(verdicts.map((verdict) => verdict.verdict)).toEqual([
      "kept",
      "kept",
      "kept",
    ]);
    expect(verdicts[1]).toEqual({
      verdict: "kept",
      reason:
        "branch feat/x is unmerged: no merged PR has it as its head. Merge its PR.",
    });
  });
});
