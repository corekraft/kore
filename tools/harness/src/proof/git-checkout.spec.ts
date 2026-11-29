import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { ProofError } from "./error.js";
import {
  checkout,
  git,
  gitOut,
  KORE_DIST,
  uncheckout,
  type GitDeps,
} from "./git-checkout.js";

// The git helpers and checkouts are one unit; the runner is its only collaborator, so it is a typed mock.
const ROOT = "/repo";
const DIR = "/repo/.kore/rehearsal/flag-head-0123456789ab";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

function depsWith(results: RunResult[] = []): GitDeps & {
  run: ReturnType<typeof vi.fn<Runner["run"]>>;
} {
  const run = vi.fn<Runner["run"]>();
  for (const result of results) {
    run.mockResolvedValueOnce(result);
  }
  const runner: Runner = { run };
  return {
    runner,
    env: { PATH: "/usr/bin", GIT_DIR: "/real/repo/.git", GIT_INDEX_FILE: "x" },
    run,
  };
}

describe("git: the environment git runs with", () => {
  it("passes the process environment without any GIT_* variable, and runs in the root", async () => {
    const deps = depsWith([OK]);
    await git(deps, ROOT, ["status", "--porcelain"]);

    expect(deps.run.mock.calls).toContainEqual([
      "git",
      ["status", "--porcelain"],
      { cwd: ROOT, env: { PATH: "/usr/bin" } },
    ]);
  });
});

describe("gitOut: reading git's output", () => {
  it("returns the trimmed output of a git call that succeeds", async () => {
    const deps = depsWith([{ ...OK, stdout: `${COMMIT}\n` }]);

    expect(await gitOut(deps, ROOT, ["rev-parse", "HEAD"], "the head")).toBe(
      COMMIT,
    );
  });

  it("refuses a failing git call, naming what it read and git's own error", async () => {
    const failure = { stdout: "", stderr: "fatal: bad\n", code: 128 };
    const deps = depsWith([failure, failure]);

    await expect(
      gitOut(deps, ROOT, ["rev-parse", "HEAD"], "the head"),
    ).rejects.toThrow(/Cannot read the head.*fatal: bad/);
    await expect(
      gitOut(deps, ROOT, ["rev-parse", "HEAD"], "the head"),
    ).rejects.toBeInstanceOf(ProofError);
  });
});

describe("checkout: a detached checkout of one commit, with kore's build linked", () => {
  it("adds the detached checkout, then links kore's build into it", async () => {
    const deps = depsWith([OK, OK]);
    await checkout(deps, ROOT, DIR, COMMIT, "head");

    expect(deps.run.mock.calls).toEqual([
      ["git", ["worktree", "add", "--detach", DIR, COMMIT], expect.anything()],
      [
        "ln",
        ["-s", `${ROOT}/${KORE_DIST}`, `${DIR}/${KORE_DIST}`],
        { cwd: ROOT },
      ],
    ]);
  });

  it("refuses a checkout that cannot be added, and links nothing", async () => {
    const deps = depsWith([
      { stdout: "", stderr: "already exists", code: 128 },
    ]);

    await expect(checkout(deps, ROOT, DIR, COMMIT, "head")).rejects.toThrow(
      /Cannot check out the head .*already exists/,
    );
    expect(deps.run).toHaveBeenCalledTimes(1);
  });

  it("removes the worktree it added when the link fails, so a rerun is not blocked by it", async () => {
    const deps = depsWith([
      OK,
      { stdout: "", stderr: "ln: File exists", code: 1 },
      OK,
    ]);

    await expect(checkout(deps, ROOT, DIR, COMMIT, "head")).rejects.toThrow(
      /Cannot link kore's build.*checkout was removed/,
    );
    expect(deps.run.mock.calls).toContainEqual([
      "git",
      ["worktree", "remove", "--force", DIR],
      expect.anything(),
    ]);
  });
});

describe("uncheckout: removing a checkout", () => {
  it("removes the worktree at the directory, forcibly", async () => {
    const deps = depsWith([OK]);
    await uncheckout(deps, ROOT, DIR);

    expect(deps.run.mock.calls).toContainEqual([
      "git",
      ["worktree", "remove", "--force", DIR],
      expect.anything(),
    ]);
  });
});
