import { describe, expect, it } from "vitest";
import type { Runner, RunOptions, RunResult } from "../runtime/index.js";
import { HoldingBuild } from "./build.js";
import type { Checked } from "./holding.js";

const COMMIT = "c".repeat(40);
const BASE = "a".repeat(40);
const BLOB = "d".repeat(40);
const TREE = "1".repeat(40);
const BUILT = "2".repeat(40);

const checked: Checked = {
  commit: COMMIT,
  ticket: 7,
  base: BASE,
  entries: [
    { path: "bin/run", mode: "100755", blob: BLOB },
    { path: "old.txt", deleted: true },
  ],
};

function world(answers: Record<string, Partial<RunResult>> = {}) {
  const calls: { git: string; options: RunOptions | undefined }[] = [];
  const known: Record<string, Partial<RunResult>> = {
    "rev-parse --verify --quiet refs/heads/holding/ticket-7": { code: 1 },
    "write-tree": { stdout: `${TREE}\n` },
    "commit-tree": { stdout: `${BUILT}\n` },
    ...answers,
  };
  const runner: Runner = {
    run(_, args, options) {
      const git = args.slice(args.indexOf("--literal-pathspecs") + 1).join(" ");
      calls.push({ git, options });
      const found =
        known[git] ?? known[git.startsWith("commit-tree") ? "commit-tree" : ""];
      return Promise.resolve({ stdout: "", stderr: "", code: 0, ...found });
    },
  };
  const build = new HoldingBuild(runner, "/repo", { HOME: "/h" }, "/tmp/index");
  return { build, calls, ran: () => calls.map((call) => call.git) };
}

const TREE_STEPS = [
  `read-tree ${BASE}`,
  "update-index --force-remove -- old.txt",
  `update-index --add --cacheinfo 100755,${BLOB},bin/run`,
  "write-tree",
];
const DIFF = `diff --no-color --no-ext-diff --no-textconv --no-renames --stat --patch ${BASE} ${TREE}`;

describe("HoldingBuild.diff", () => {
  it("shows the diff of the manifest against the base and makes no commit", async () => {
    const { build, ran } = world({ [DIFF]: { stdout: "the diff" } });

    expect(await build.diff(checked)).toBe("the diff");
    expect(ran()).toEqual([...TREE_STEPS, DIFF]);
  });

  it("builds the tree in its own index, not the index of the checkout", async () => {
    const { build, calls } = world();

    await build.diff(checked);

    for (const { options } of calls.slice(0, TREE_STEPS.length)) {
      expect(options?.env).toEqual({
        HOME: "/h",
        GIT_INDEX_FILE: "/tmp/index",
      });
    }
  });
});

describe("HoldingBuild.commit", () => {
  it("commits on the base, adds a worktree and only then merges main", async () => {
    const { build, ran } = world();

    expect(await build.commit(checked, "/repo/w")).toEqual({
      commit: BUILT,
      branch: "holding/ticket-7",
      worktree: "/repo/w",
    });
    expect(ran()).toEqual([
      "rev-parse --verify --quiet refs/heads/holding/ticket-7",
      ...TREE_STEPS,
      `commit-tree ${TREE} -p ${BASE} -m chore: apply the result of sandbox ticket 7 -m Holding commit: ${COMMIT}`,
      `worktree add -b holding/ticket-7 /repo/w ${BUILT}`,
      "-C /repo/w merge --no-edit origin/main",
    ]);
  });

  it("keeps the commit and says why when main does not merge", async () => {
    const { build } = world({
      "-C /repo/w merge --no-edit origin/main": {
        stdout: "CONFLICT in a\n",
        code: 1,
      },
    });

    expect(await build.commit(checked, "/repo/w")).toMatchObject({
      commit: BUILT,
      mergeProblem: "CONFLICT in a",
    });
  });

  it("builds nothing over the branch of an earlier run and says how to remove it", async () => {
    const { build, ran } = world({
      "rev-parse --verify --quiet refs/heads/holding/ticket-7": { code: 0 },
    });

    await expect(build.commit(checked, "/repo/w")).rejects.toThrow(
      "`git worktree remove /repo/w` and `git branch -D holding/ticket-7`",
    );
    expect(ran()).toHaveLength(1);
  });

  it("stops at a git command that fails", async () => {
    const { build, ran } = world({
      "write-tree": { stderr: "fatal: unmerged\n", code: 128 },
    });

    await expect(build.commit(checked, "/repo/w")).rejects.toThrow(
      "`git write-tree` failed: fatal: unmerged.",
    );
    expect(ran().at(-1)).toBe("write-tree");
  });
});
