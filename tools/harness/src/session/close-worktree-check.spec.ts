import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RunResult } from "../runtime/index.js";
import { fakeRunner, failed, ok } from "./fake-runner-support.js";
import { checkMergedWorktree } from "./close-worktree-check.js";
import { ignoredStop } from "./close-worktree-ignored.js";
import { describeFailure } from "./describe-failure.js";

vi.mock("./describe-failure.js", () => ({
  describeFailure: vi.fn(() => "git said no"),
}));
vi.mock("./close-worktree-ignored.js", () => ({ ignoredStop: vi.fn() }));

const worktree = { path: "/main/.claude/worktrees/x", branch: "feat/x" };
const MAIN = "/main";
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
const MERGED_AT = "abc123";
const REFUSAL = { cause: "ignoredStop refused it.", fix: "Fix it." };

/** What each read answers. A test overrides only the read it is about. */
interface Reads {
  gh: Partial<RunResult>;
  head: Partial<RunResult>;
  status: Partial<RunResult>;
}
const SAFE: Reads = {
  gh: ok(`[{"number":12,"headRefOid":"${MERGED_AT}"}]`),
  head: ok(`${MERGED_AT}\n`),
  status: ok(""),
};

/** A fake runner: gh lists one merged PR at MERGED_AT, rev-parse reads `head`, and status reads `status`. */
function runnerWith(reads: Partial<Reads> = {}) {
  const all = { ...SAFE, ...reads };
  return fakeRunner((command, args) => {
    if (command === "gh") {
      return all.gh;
    }
    if (args[0] === "rev-parse") {
      return all.head;
    }
    return all.status;
  });
}

const checkIt = (fake: ReturnType<typeof runnerWith>) =>
  checkMergedWorktree(fake.runner, worktree, MAIN);

/** The arguments of each `run` call, in order: the list a test asserts on. */
const argsOf = (run: { mock: { calls: unknown[][] } }) =>
  run.mock.calls.map((call) => call[1]);

beforeEach(() => {
  vi.mocked(describeFailure).mockReturnValue("git said no");
});

describe("checkMergedWorktree only reads, and returns what removeMergedWorktree refuses with", () => {
  it("returns the HEAD it read for a merged, clean worktree, and removes nothing", async () => {
    const fake = runnerWith();
    expect(await checkIt(fake)).toEqual({ mergeable: MERGED_AT });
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

describe("checkMergedWorktree refuses with the cause and the fix, and removes nothing", () => {
  it("names the branch as unmerged when no merged PR has it as its head", async () => {
    const fake = runnerWith({ gh: ok("[]") });
    expect(await checkIt(fake)).toEqual({
      cause: "branch feat/x is unmerged: no merged PR has it as its head.",
      fix: "Merge its PR.",
    });
    expect(argsOf(fake.run)).toEqual([GH]);
  });

  it("says gh cannot say when gh fails, and to fix gh", async () => {
    vi.mocked(describeFailure).mockReturnValue("not logged in");
    const fake = runnerWith({ gh: failed("not logged in") });
    expect(await checkIt(fake)).toEqual({
      cause: "could not check whether feat/x is merged: not logged in.",
      fix: "Fix gh (for example with `gh auth status`).",
    });
    expect(argsOf(fake.run)).toEqual([GH]);
  });

  it("says gh's answer is unreadable when it is not a list of PRs with heads", async () => {
    const fake = runnerWith({ gh: ok('[{"number":12}]') });
    expect(await checkIt(fake)).toEqual({
      cause: "could not read gh's answer about feat/x.",
      fix: "Fix gh (for example with `gh auth status`).",
    });
    expect(argsOf(fake.run)).toEqual([GH]);
  });

  it("refuses when commits were added after the merge, naming both commits", async () => {
    const fake = runnerWith({ head: ok("def456\n") });
    expect(await checkIt(fake)).toEqual({
      cause:
        "worktree /main/.claude/worktrees/x is at def456, but the merged PR's head is abc123: commits were added after the merge.",
      fix: "Merge the newer commits.",
    });
    expect(argsOf(fake.run)).toEqual([GH, REV]);
  });

  it("refuses when the worktree HEAD cannot be read", async () => {
    vi.mocked(describeFailure).mockReturnValue("not a git repository");
    const fake = runnerWith({ head: failed("not a git repository") });
    expect(await checkIt(fake)).toEqual({
      cause:
        "could not read the HEAD of worktree /main/.claude/worktrees/x: not a git repository.",
      fix: "Fix the worktree at /main/.claude/worktrees/x.",
    });
    expect(argsOf(fake.run)).toEqual([GH, REV]);
  });
});

describe("checkMergedWorktree passes ignoredStop's refusal through", () => {
  it("asks ignoredStop only about the '!! ' lines, and returns its refusal", async () => {
    vi.mocked(ignoredStop).mockResolvedValueOnce(REFUSAL);
    const fake = runnerWith({ status: ok("!! .env\n") });
    expect(await checkIt(fake)).toEqual(REFUSAL);
    expect(ignoredStop).toHaveBeenCalledWith(fake.runner, worktree.path, [
      "!! .env",
    ]);
    expect(argsOf(fake.run)).toEqual([GH, REV, STATUS]);
  });
});
