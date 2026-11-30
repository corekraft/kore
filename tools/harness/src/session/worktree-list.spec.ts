import { describe, expect, it } from "vitest";
import { parseWorktreeList } from "./worktree-list.js";

/** Joins porcelain lines the way `git worktree list --porcelain` prints them. */
function porcelain(...lines: string[]): string {
  return lines.join("\n");
}

describe("parseWorktreeList: the kinds of checkout", () => {
  it("lists the main checkout with its path and branch and no flags set", () => {
    const stdout = porcelain(
      "worktree /repo",
      "HEAD 1111111111111111111111111111111111111111",
      "branch refs/heads/main",
      "",
    );

    expect(parseWorktreeList(stdout)).toStrictEqual([
      {
        path: "/repo",
        branch: "main",
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
      },
    ]);
  });

  it("strips refs/heads/ from a branch and keeps the rest of a slashed name", () => {
    const stdout = porcelain(
      "worktree /repo/.claude/worktrees/issue-1",
      "HEAD 2222222222222222222222222222222222222222",
      "branch refs/heads/feature/issue-1-parse",
      "",
    );

    const [entry] = parseWorktreeList(stdout);

    expect(entry?.branch).toBe("feature/issue-1-parse");
  });

  it("reports a detached HEAD with no branch", () => {
    const stdout = porcelain(
      "worktree /repo/.claude/worktrees/scratch",
      "HEAD 3333333333333333333333333333333333333333",
      "detached",
      "",
    );

    const [entry] = parseWorktreeList(stdout);

    expect(entry).toStrictEqual({
      path: "/repo/.claude/worktrees/scratch",
      detached: true,
      bare: false,
      locked: false,
      prunable: false,
    });
    expect(entry).not.toHaveProperty("branch");
  });

  it("reports a bare repository with no branch and not as detached", () => {
    const stdout = porcelain("worktree /srv/kore.git", "bare", "");

    const [entry] = parseWorktreeList(stdout);

    expect(entry).toStrictEqual({
      path: "/srv/kore.git",
      detached: false,
      bare: true,
      locked: false,
      prunable: false,
    });
  });
});

describe("parseWorktreeList: the flags a worktree can carry", () => {
  it("marks a locked worktree whether or not git gave a reason", () => {
    const stdout = porcelain(
      "worktree /repo/.claude/worktrees/held",
      "HEAD 4444444444444444444444444444444444444444",
      "branch refs/heads/held",
      "locked",
      "",
      "worktree /repo/.claude/worktrees/held-with-reason",
      "HEAD 5555555555555555555555555555555555555555",
      "branch refs/heads/held-with-reason",
      "locked the drive is mounted read-only",
      "",
    );

    const [noReason, withReason] = parseWorktreeList(stdout);

    expect(noReason).toMatchObject({ branch: "held", locked: true });
    expect(withReason).toMatchObject({
      branch: "held-with-reason",
      locked: true,
    });
    expect(withReason).not.toHaveProperty("reason");
  });

  it("marks a prunable worktree whether or not git gave a reason", () => {
    const stdout = porcelain(
      "worktree /repo/.claude/worktrees/gone",
      "HEAD 6666666666666666666666666666666666666666",
      "branch refs/heads/gone",
      "prunable gitdir file points to non-existent location",
      "",
      "worktree /repo/.claude/worktrees/gone-bare-reason",
      "HEAD 6767676767676767676767676767676767676767",
      "branch refs/heads/gone-bare-reason",
      "prunable",
      "",
    );

    const [withReason, noReason] = parseWorktreeList(stdout);

    expect(withReason).toMatchObject({
      branch: "gone",
      prunable: true,
      locked: false,
    });
    expect(noReason).toMatchObject({
      branch: "gone-bare-reason",
      prunable: true,
      locked: false,
    });
    expect(noReason).not.toHaveProperty("reason");
  });

  it("ignores keys it does not know, and does not read HEAD as a flag", () => {
    const stdout = porcelain(
      "worktree /repo",
      "HEAD cccccccccccccccccccccccccccccccccccccccc",
      "branch refs/heads/main",
      "some-future-key with a value",
      "",
    );

    expect(parseWorktreeList(stdout)).toStrictEqual([
      {
        path: "/repo",
        branch: "main",
        detached: false,
        bare: false,
        locked: false,
        prunable: false,
      },
    ]);
  });
});

describe("parseWorktreeList: the shape of the output", () => {
  it("keeps every entry in the order git printed them", () => {
    const stdout = porcelain(
      "worktree /repo",
      "HEAD 7777777777777777777777777777777777777777",
      "branch refs/heads/main",
      "",
      "worktree /repo/.claude/worktrees/a",
      "HEAD 8888888888888888888888888888888888888888",
      "detached",
      "",
      "worktree /repo/.claude/worktrees/b",
      "HEAD 9999999999999999999999999999999999999999",
      "branch refs/heads/b",
      "",
    );

    expect(parseWorktreeList(stdout).map((entry) => entry.path)).toStrictEqual([
      "/repo",
      "/repo/.claude/worktrees/a",
      "/repo/.claude/worktrees/b",
    ]);
  });

  it("returns no entries for empty output", () => {
    expect(parseWorktreeList("")).toStrictEqual([]);
  });

  it("parses the last entry when the output has no trailing newline", () => {
    const stdout = porcelain(
      "worktree /repo",
      "HEAD aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      "branch refs/heads/main",
      "",
      "worktree /repo/.claude/worktrees/last",
      "HEAD bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      "branch refs/heads/last",
    );

    const entries = parseWorktreeList(stdout);

    expect(entries.map((entry) => entry.path)).toStrictEqual([
      "/repo",
      "/repo/.claude/worktrees/last",
    ]);
    expect(entries[1]).toMatchObject({ branch: "last", detached: false });
  });

  it("keeps a path that contains spaces whole", () => {
    const stdout = porcelain(
      "worktree /Users/someone/My Projects/kore",
      "HEAD dddddddddddddddddddddddddddddddddddddddd",
      "branch refs/heads/main",
      "",
    );

    const [entry] = parseWorktreeList(stdout);

    expect(entry?.path).toBe("/Users/someone/My Projects/kore");
  });
});
