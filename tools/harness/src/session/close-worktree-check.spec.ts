import { describe, expect, it } from "vitest";
import { fakeRunner, ok } from "./close-support.js";
import { checkMergedWorktree } from "./close-worktree-check.js";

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

/** A fake runner: gh lists one merged PR at MERGED_AT, rev-parse reads MERGED_AT, and status reads `status`. */
function runnerWith(status = "") {
  return fakeRunner((command, args) => {
    if (command === "gh") {
      return ok(`[{"number":12,"headRefOid":"${MERGED_AT}"}]`);
    }
    if (args[0] === "rev-parse") {
      return ok(`${MERGED_AT}\n`);
    }
    return ok(status);
  });
}

const checkIt = (fake: ReturnType<typeof runnerWith>) =>
  checkMergedWorktree(fake.runner, worktree, MAIN);

describe("checkMergedWorktree only reads, and returns what removeMergedWorktree refuses with", () => {
  it("returns the HEAD it read for a merged, clean worktree, and removes nothing", async () => {
    const fake = runnerWith();
    expect(await checkIt(fake)).toEqual({ mergeable: MERGED_AT });
    expect(fake.run.mock.calls.map((call) => call[1])).toEqual([
      GH,
      REV,
      STATUS,
    ]);
  });

  it("returns the same cause and fix for uncommitted changes, and removes nothing", async () => {
    const fake = runnerWith(" M src/index.ts\n");
    expect(await checkIt(fake)).toEqual({
      cause:
        "worktree /main/.claude/worktrees/x has uncommitted or untracked changes.",
      fix: "Commit, stash or delete them.",
    });
    expect(fake.run.mock.calls.map((call) => call[1])).toEqual([
      GH,
      REV,
      STATUS,
    ]);
  });
});
