import { describe, expect, it } from "vitest";
import type { Runner, RunOptions, RunResult } from "../runtime/index.js";
import { HoldingBuild } from "./build.js";
import type { Checked } from "./holding.js";

const COMMIT = "c".repeat(40);
const BASE = "a".repeat(40);
const BLOB = "d".repeat(40);
const TREE = "1".repeat(40);
const BUILT = "2".repeat(40);
const MAIN = "3".repeat(40);
const RECORDED = "config --get branch.holding/ticket-7.holdingMain";
const HOLDS_MAIN = `merge-base --is-ancestor ${MAIN} refs/heads/holding/ticket-7`;
const TITLE = "Add the work routes of the relay";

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
    [RECORDED]: { code: 1 },
    "rev-parse origin/main": { stdout: `${MAIN}\n` },
    [HOLDS_MAIN]: { code: 1 },
    "commit-tree": { stdout: `${BUILT}\n` },
    ...answers,
  };
  const runner: Runner = {
    run(command, args, options) {
      if (command !== "git") {
        return Promise.resolve({ stdout: "", stderr: "", code: 0 });
      }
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
  it("refuses a title that holds a credential, and commits nothing", async () => {
    const { build, ran } = world();
    const madeUp = `${["sk", "ant", ""].join("-")}${"made-up-".repeat(4)}`;

    await expect(build.commit(checked, `see ${madeUp}`, "/w")).rejects.toThrow(
      "The commit message holds a secret",
    );
    expect(ran()).toEqual([]);
  });

  it("commits on the base, adds a worktree and only then merges main", async () => {
    const { build, ran } = world();

    expect(await build.commit(checked, TITLE, "/repo/w")).toEqual({
      commit: BUILT,
      branch: "holding/ticket-7",
      worktree: "/repo/w",
    });
    expect(ran()).toEqual([
      "rev-parse --verify --quiet refs/heads/holding/ticket-7",
      ...TREE_STEPS,
      `commit-tree ${TREE} -p ${BASE} -m chore: apply the sandbox result of ${TITLE} -m Refs #7 -m Holding commit: ${COMMIT}`,
      `worktree add -b holding/ticket-7 /repo/w ${BUILT}`,
      RECORDED,
      "rev-parse origin/main",
      `config branch.holding/ticket-7.holdingMain ${MAIN}`,
      HOLDS_MAIN,
      `-C /repo/w merge --no-edit ${MAIN}`,
    ]);
  });

  it("keeps the commit and says why when main does not merge", async () => {
    const { build } = world({
      [`-C /repo/w merge --no-edit ${MAIN}`]: {
        stdout: "CONFLICT in a\n",
        code: 1,
      },
    });

    expect(await build.commit(checked, TITLE, "/repo/w")).toMatchObject({
      commit: BUILT,
      mergeProblem: "CONFLICT in a",
    });
  });

  it("does not take a fatal merge error for a conflict", async () => {
    const { build } = world({
      [`-C /repo/w merge --no-edit ${MAIN}`]: {
        stderr: "fatal: no memory\n",
        code: 128,
      },
    });

    await expect(build.commit(checked, TITLE, "/repo/w")).rejects.toThrow(
      `\`git -C /repo/w merge --no-edit ${MAIN}\` failed: fatal: no memory.`,
    );
  });

  it("stops at a git command that fails", async () => {
    const { build, ran } = world({
      "write-tree": { stderr: "fatal: unmerged\n", code: 128 },
    });

    await expect(build.commit(checked, TITLE, "/repo/w")).rejects.toThrow(
      "`git write-tree` failed: fatal: unmerged.",
    );
    expect(ran().at(-1)).toBe("write-tree");
  });
});

const EXISTS = "rev-parse --verify --quiet refs/heads/holding/ticket-7";
const EARLIER = `log --format=%H %T %P --grep=^Holding commit: ${COMMIT}$ ${BASE}..refs/heads/holding/ticket-7`;
const LIST = "worktree list --porcelain";
const at = (path: string) =>
  `worktree /repo\nbranch refs/heads/main\n\nworktree ${path}\nbranch refs/heads/holding/ticket-7\n`;
const earlierRun = (more: Record<string, Partial<RunResult>> = {}) =>
  world({
    [EXISTS]: { code: 0 },
    [EARLIER]: { stdout: `${BUILT} ${TREE} ${BASE}\n` },
    "-C /old rev-parse --verify --quiet MERGE_HEAD": { code: 1 },
    "-C /repo/w rev-parse --verify --quiet MERGE_HEAD": { code: 1 },
    ...more,
  });

describe("HoldingBuild.commit after a run that stopped partway", () => {
  it("adds the missing worktree to the commit of the earlier run and merges", async () => {
    const { build, ran } = earlierRun();

    expect(await build.commit(checked, TITLE, "/repo/w")).toEqual({
      commit: BUILT,
      branch: "holding/ticket-7",
      worktree: "/repo/w",
    });
    expect(ran()).toContain("worktree add /repo/w holding/ticket-7");
    expect(ran().join("\n")).not.toContain("commit-tree");
    expect(ran().at(-1)).toBe(`-C /repo/w merge --no-edit ${MAIN}`);
  });

  it("merges in the worktree that already holds the branch", async () => {
    const { build, ran } = earlierRun({ [LIST]: { stdout: at("/old") } });

    expect(await build.commit(checked, TITLE, "/repo/w")).toMatchObject({
      worktree: "/old",
    });
    expect(ran().join("\n")).not.toContain("worktree add");
    expect(ran().at(-1)).toBe(`-C /old merge --no-edit ${MAIN}`);
  });

  it("leaves an open merge as it is and says to resolve it", async () => {
    const { build, ran } = earlierRun({
      [LIST]: { stdout: at("/old") },
      "-C /old rev-parse --verify --quiet MERGE_HEAD": { code: 0 },
    });

    expect(await build.commit(checked, TITLE, "/repo/w")).toMatchObject({
      mergeProblem: "A merge is open in /old. Resolve it and commit it there.",
    });
    expect(ran().join("\n")).not.toContain(" merge --no-edit");
  });

  it.each([
    [
      at("/old"),
      "Keep the work in /old, or remove it with `git worktree remove /old` (add `--force` to drop its changes). Then run `git branch -D holding/ticket-7` and run this again.",
    ],
    ["", "Run `git branch -D holding/ticket-7` and run this again."],
  ])(
    "builds nothing over a branch that holds another commit",
    async (listed, fix) => {
      const { build, ran } = earlierRun({
        [EARLIER]: { stdout: `${BUILT} ${BLOB} ${BASE}\n` },
        [LIST]: { stdout: listed },
      });

      await expect(build.commit(checked, TITLE, "/repo/w")).rejects.toThrow(
        `The branch holding/ticket-7 does not hold this holding commit. ${fix}`,
      );
      expect(ran().join("\n")).not.toContain("worktree add");
    },
  );
});

describe("HoldingBuild.commit and the main that the first run merged", () => {
  const recorded = { [RECORDED]: { stdout: `${MAIN}\n` } };

  it("does not merge again when the branch holds it, so a rerun adds nothing", async () => {
    const { build, ran } = earlierRun({
      ...recorded,
      [HOLDS_MAIN]: { code: 0 },
    });

    expect(await build.commit(checked, TITLE, "/repo/w")).toMatchObject({
      commit: BUILT,
    });
    expect(ran().join("\n")).not.toContain(" merge --no-edit");
    expect(ran()).not.toContain("rev-parse origin/main");
  });

  it("merges that one, not a newer one, when the branch does not hold it yet", async () => {
    const { build, ran } = earlierRun(recorded);

    await build.commit(checked, TITLE, "/repo/w");

    expect(ran().at(-1)).toBe(`-C /repo/w merge --no-edit ${MAIN}`);
    expect(ran()).not.toContain("rev-parse origin/main");
  });
});
