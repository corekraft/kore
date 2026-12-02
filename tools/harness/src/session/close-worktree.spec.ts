import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { removeMergedWorktree, type PrunedWorktree } from "./close-worktree.js";
import {
  checkMergedWorktree,
  type Mergeable,
  type Stop,
} from "./close-worktree-check.js";
import { describeFailure } from "./describe-failure.js";
import { failed, fakeRunner, ok } from "./fake-runner-support.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));
vi.mock("./close-worktree-check.js", () => ({ checkMergedWorktree: vi.fn() }));

const worktree = { path: "/main/.claude/worktrees/x", branch: "feat/x" };
const MAIN = "/main";
const RERUN = "session close image-trust-writer --remove-worktree";
const THEN = `Then rerun \`${RERUN}\`.`;
const KEPT = "Kept worktree /main/.claude/worktrees/x and branch feat/x.";
const REMOVE = ["worktree", "remove", worktree.path];
const DELETE = ["branch", "-D", "feat/x"];
const MERGED_AT = "abc123";
const MERGEABLE: Mergeable = { mergeable: MERGED_AT };

/** What each step answers. A test overrides only the step it is about. */
interface Steps {
  remove: Partial<RunResult>;
  branch: Partial<RunResult>;
}
const SAFE: Steps = { remove: ok(), branch: ok() };

/** The name a runner call is known by in the call-order specs. */
const stepOf = (args: readonly string[]): string =>
  args[0] === "worktree" ? "REMOVE" : "DELETE";

/** A fake runner that answers each step from `SAFE`, with the given steps replaced; each call's step name goes to `log`. */
function runnerWith(steps: Partial<Steps> = {}, log: string[] = []) {
  const all = { ...SAFE, ...steps };
  return fakeRunner((_command, args) => {
    log.push(stepOf(args));
    return args[0] === "worktree" ? all.remove : all.branch;
  });
}

/** The arguments of each `run` call, in order: the list a test asserts on. */
const argsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => call[1]);

/** A fake recorder for the worktree.pruned write: it succeeds, or refuses with `error`; a call is logged as "record". */
const recorder = (error?: string, log: string[] = []) =>
  vi.fn((_pruned: PrunedWorktree) => {
    log.push("record");
    return Promise.resolve(error);
  });

/** The merge check's answer: a refusal, or `{ mergeable }`; each call is logged as "CHECK" when `log` is given. */
function checkSays(answer: Stop | Mergeable, log: string[] = []) {
  vi.mocked(checkMergedWorktree).mockImplementation(async () => {
    log.push("CHECK");
    return answer;
  });
}

const removeIt = (
  fake: ReturnType<typeof runnerWith>,
  record: ReturnType<typeof recorder> = recorder(),
) => removeMergedWorktree(fake.runner, worktree, MAIN, RERUN, record);

beforeEach(() => {
  vi.mocked(describeFailure).mockReturnValue("git said no");
  checkSays(MERGEABLE);
});

describe("removeMergedWorktree when the branch is merged and the tree is clean", () => {
  it("removes the worktree without force, then force-deletes the branch, and names both", async () => {
    const fake = runnerWith();
    expect(await removeIt(fake)).toEqual({
      removed: true,
      message:
        "Removed worktree /main/.claude/worktrees/x and deleted branch feat/x.",
    });
    expect(argsOf(fake.run)).toEqual([REMOVE, DELETE]);
  });

  it("asks the merge check from the main checkout, and runs the removal and the branch delete there too", async () => {
    const fake = runnerWith();
    await removeIt(fake);
    expect(checkMergedWorktree).toHaveBeenCalledExactlyOnceWith(
      fake.runner,
      worktree,
      MAIN,
    );
    expect(fake.run.mock.calls.map((call) => call[2])).toEqual([
      { cwd: MAIN },
      { cwd: MAIN },
    ]);
  });
});

describe("removeMergedWorktree refusals keep both and name the fix and the rerun", () => {
  it("names the branch as unmerged when the merge check refuses it, and removes nothing", async () => {
    checkSays({
      cause: "branch feat/x is unmerged: no merged PR has it as its head.",
      fix: "Merge its PR.",
    });
    const fake = runnerWith();
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `branch feat/x is unmerged: no merged PR has it as its head. ${KEPT} Merge its PR. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([]);
  });

  it("names the worktree when the merge check refuses its changes, and says to commit, stash or delete them", async () => {
    checkSays({
      cause:
        "worktree /main/.claude/worktrees/x has uncommitted or untracked changes.",
      fix: "Commit, stash or delete them.",
    });
    const fake = runnerWith();
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `worktree /main/.claude/worktrees/x has uncommitted or untracked changes. ${KEPT} Commit, stash or delete them. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([]);
  });

  it("keeps both when the merge check cannot reach gh, and says to fix gh", async () => {
    checkSays({
      cause: "could not check whether feat/x is merged: not logged in.",
      fix: "Fix gh (for example with `gh auth status`).",
    });
    const fake = runnerWith();
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `could not check whether feat/x is merged: not logged in. ${KEPT} Fix gh (for example with \`gh auth status\`). ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([]);
  });

  it("keeps the branch and says what to clear when git cannot remove the worktree", async () => {
    vi.mocked(describeFailure).mockReturnValue("locked");
    const fake = runnerWith({ remove: failed("locked") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason: `git worktree remove /main/.claude/worktrees/x failed: locked. ${KEPT} Clear what blocks it, such as a locked or ignored file. ${THEN}`,
    });
    expect(argsOf(fake.run)).toEqual([REMOVE]);
  });

  it("reports that the worktree is gone when the branch cannot be deleted, and says to finish by hand", async () => {
    vi.mocked(describeFailure).mockReturnValue("busy");
    const fake = runnerWith({ branch: failed("busy") });
    expect(await removeIt(fake)).toEqual({
      removed: false,
      reason:
        "Removed worktree /main/.claude/worktrees/x, but git branch -D feat/x failed: busy. Finish by hand with `git branch -D feat/x`.",
    });
    expect(argsOf(fake.run)).toEqual([REMOVE, DELETE]);
  });
});

describe("removeMergedWorktree records the pruned worktree after its checks and before removing it", () => {
  it("runs the merge check, then records the path, branch and HEAD sha, then removes the worktree and deletes the branch", async () => {
    const log: string[] = [];
    const record = recorder(undefined, log);
    checkSays(MERGEABLE, log);
    const fake = runnerWith({}, log);
    expect(await removeIt(fake, record)).toEqual({
      removed: true,
      message:
        "Removed worktree /main/.claude/worktrees/x and deleted branch feat/x.",
    });
    expect(log).toEqual(["CHECK", "record", "REMOVE", "DELETE"]);
    expect(record).toHaveBeenCalledExactlyOnceWith({
      path: worktree.path,
      branch: "feat/x",
      sha: MERGED_AT,
    });
  });

  it("keeps the worktree and the branch when the write fails, names the write error, and removes nothing", async () => {
    const log: string[] = [];
    const record = recorder("EROFS: read-only file system", log);
    checkSays(MERGEABLE, log);
    const fake = runnerWith({}, log);
    expect(await removeIt(fake, record)).toEqual({
      removed: false,
      reason: `could not record worktree.pruned for ${worktree.path}: EROFS: read-only file system. ${KEPT} Fix the ledger write that failed. ${THEN}`,
    });
    expect(log).toEqual(["CHECK", "record"]);
    expect(argsOf(fake.run)).toEqual([]);
  });

  it("writes nothing and removes nothing when the merge check refuses the worktree", async () => {
    checkSays({ cause: "branch feat/x is unmerged.", fix: "Merge its PR." });
    const record = recorder();
    const fake = runnerWith();
    await removeIt(fake, record);
    expect(record).not.toHaveBeenCalled();
    expect(argsOf(fake.run)).toEqual([]);
  });
});
