import { describe, expect, it } from "vitest";
import { JudgeError } from "../judge/index.js";
import { checkoutOf } from "./checkout.js";
import { contextWith, WORKTREES } from "./quick-checks-support.js";

const RERUN_COMMAND = "harness pr quick-checks";

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe("checkoutOf reads the checkout only when the caller names a head", () => {
  it("returns the root with no head when the caller names no --head", async () => {
    const { context, run } = contextWith([], {});
    await expect(checkoutOf(context, RERUN_COMMAND)).resolves.toEqual({
      root: "/repo",
      head: undefined,
    });
    expect(run).not.toHaveBeenCalled();
  });
});

describe("checkoutOf refuses when git cannot list the worktrees", () => {
  it("throws a JudgeError that names the worktree list command and the rerun command", async () => {
    const { context } = contextWith(
      [],
      {
        "git worktree list --porcelain": {
          code: 128,
          stdout: "",
          stderr: "fatal: not a git repository",
        },
      },
      [],
      { head: "9818-repairs" },
    );
    const error = await failureOf(checkoutOf(context, RERUN_COMMAND));
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      "git could not list the worktrees: fatal: not a git repository. Run `git worktree list` in this checkout, then rerun `harness pr quick-checks --head 9818-repairs`.",
    );
  });
});

describe("checkoutOf returns the worktree that holds a live branch", () => {
  it("returns the path of the live worktree on the named branch", async () => {
    const { context } = contextWith(
      [],
      { "git worktree list --porcelain": WORKTREES },
      [],
      { head: "other-branch" },
    );
    await expect(checkoutOf(context, RERUN_COMMAND)).resolves.toEqual({
      root: "/wt/other",
      head: "other-branch",
    });
  });
});

describe("checkoutOf refuses a branch held only by a prunable worktree", () => {
  it("throws a JudgeError that names the remove and add commands and the rerun command", async () => {
    const porcelain = [
      "worktree /repo",
      "HEAD 1111",
      "branch refs/heads/main",
      "",
      "worktree /wt/gone",
      "HEAD 3333",
      "branch refs/heads/stale-branch",
      "prunable gitdir file points to non-existent location",
      "",
    ].join("\n");
    const { context } = contextWith(
      [],
      {
        "git worktree list --porcelain": {
          code: 0,
          stdout: porcelain,
          stderr: "",
        },
      },
      [],
      { head: "stale-branch" },
    );
    const error = await failureOf(checkoutOf(context, RERUN_COMMAND));
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      "The worktree at /wt/gone lists branch `stale-branch`, but it is prunable, so no checkout holds the branch. Run `git worktree remove /wt/gone` to drop that one stale entry, then `git worktree add <dir> stale-branch` to check the branch out, then rerun `harness pr quick-checks --head stale-branch`.",
    );
  });
});

describe("checkoutOf refuses a branch that no worktree lists", () => {
  it("throws a JudgeError that names the add command and the rerun command", async () => {
    const { context } = contextWith(
      [],
      { "git worktree list --porcelain": WORKTREES },
      [],
      { head: "nobody" },
    );
    const error = await failureOf(checkoutOf(context, RERUN_COMMAND));
    expect(error).toBeInstanceOf(JudgeError);
    expect((error as Error).message).toBe(
      "No checkout holds branch `nobody`, so the quick checks cannot read it. Check it out with `git worktree add <dir> nobody`, then rerun `harness pr quick-checks --head nobody`.",
    );
  });
});
