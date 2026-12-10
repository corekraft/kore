import { describe, expect, it, vi } from "vitest";
import { foreignCheckout } from "./foreign-checkout.js";
import { withoutGitEnv } from "./main-root.js";
import type { RunOptions, RunResult, Runner } from "./runner.js";

vi.mock("./main-root.js", () => ({
  withoutGitEnv: vi.fn(() => ({ PATH: "/usr/bin" })),
}));

const WORKTREE = "/repo/.claude/worktrees/issue-4355-writer";
const MAIN = "/repo";
const COMMON = "/repo/.git";
const WORKTREE_GIT_DIR = "/repo/.git/worktrees/issue-4355-writer";
const OTHER = "/other";
const OTHER_COMMON = "/other/.git";

interface Location {
  top: string;
  gitDir: string;
  common: string;
}

const TOP = "rev-parse --show-toplevel";
const GIT_DIR = "rev-parse --path-format=absolute --git-dir";
const COMMON_DIR = "rev-parse --path-format=absolute --git-common-dir";

const MAIN_LOCATION: Location = { top: MAIN, gitDir: COMMON, common: COMMON };
const WORKTREE_LOCATION: Location = {
  top: WORKTREE,
  gitDir: WORKTREE_GIT_DIR,
  common: COMMON,
};
const OTHER_LOCATION: Location = {
  top: OTHER,
  gitDir: OTHER_COMMON,
  common: OTHER_COMMON,
};

const NOT_A_REPOSITORY: RunResult = {
  stdout: "",
  stderr: "fatal: not a git repository\n",
  code: 128,
};

function answer(text: string): RunResult {
  return { stdout: `${text}\n`, stderr: "", code: 0 };
}

function gitAt(locations: Record<string, Location>) {
  const run = vi.fn<Runner["run"]>(
    (_command: string, args: readonly string[], options?: RunOptions) => {
      const location = locations[options?.cwd ?? ""];
      if (location === undefined) {
        return Promise.resolve(NOT_A_REPOSITORY);
      }
      const query = args.join(" ");
      if (query === TOP) {
        return Promise.resolve(answer(location.top));
      }
      if (query === GIT_DIR) {
        return Promise.resolve(answer(location.gitDir));
      }
      if (query === COMMON_DIR) {
        return Promise.resolve(answer(location.common));
      }
      return Promise.resolve(NOT_A_REPOSITORY);
    },
  );
  return { runner: { run } as Runner, run };
}

describe("foreignCheckout: a write from a linked worktree into another checkout", () => {
  it("names the worktree and the checkout the write would land in", async () => {
    const { runner } = gitAt({
      [WORKTREE]: WORKTREE_LOCATION,
      [MAIN]: MAIN_LOCATION,
    });
    expect(await foreignCheckout({ runner, env: {} }, WORKTREE, MAIN)).toEqual({
      worktree: WORKTREE,
      checkout: MAIN,
    });
  });

  it("allows a write into the worktree's own checkout", async () => {
    const { runner } = gitAt({ [WORKTREE]: WORKTREE_LOCATION });
    expect(
      await foreignCheckout({ runner, env: {} }, WORKTREE, WORKTREE),
    ).toBeUndefined();
  });

  it("allows a write from the main checkout, which is not a linked worktree", async () => {
    const { runner } = gitAt({
      [MAIN]: MAIN_LOCATION,
      [WORKTREE]: WORKTREE_LOCATION,
    });
    expect(
      await foreignCheckout({ runner, env: {} }, MAIN, WORKTREE),
    ).toBeUndefined();
  });

  it("allows a write into a checkout of another repository", async () => {
    const { runner } = gitAt({
      [WORKTREE]: WORKTREE_LOCATION,
      [OTHER]: OTHER_LOCATION,
    });
    expect(
      await foreignCheckout({ runner, env: {} }, WORKTREE, OTHER),
    ).toBeUndefined();
  });

  it("allows the write when git cannot answer for the current directory", async () => {
    const { runner } = gitAt({ [MAIN]: MAIN_LOCATION });
    expect(
      await foreignCheckout({ runner, env: {} }, WORKTREE, MAIN),
    ).toBeUndefined();
  });

  it("allows the write when git cannot answer for the root", async () => {
    const { runner } = gitAt({ [WORKTREE]: WORKTREE_LOCATION });
    expect(
      await foreignCheckout({ runner, env: {} }, WORKTREE, MAIN),
    ).toBeUndefined();
  });

  it("asks git with the environment that drops the GIT_ variables of a hook", async () => {
    const { runner, run } = gitAt({
      [WORKTREE]: WORKTREE_LOCATION,
      [MAIN]: MAIN_LOCATION,
    });
    const env = { PATH: "/usr/bin", GIT_DIR: "/elsewhere/.git" };
    await foreignCheckout({ runner, env }, WORKTREE, MAIN);
    expect(withoutGitEnv).toHaveBeenCalledWith(env);
    expect(run.mock.calls.length).toBeGreaterThan(0);
    for (const [, , options] of run.mock.calls) {
      expect(options?.env).toEqual({ PATH: "/usr/bin" });
    }
  });
});
