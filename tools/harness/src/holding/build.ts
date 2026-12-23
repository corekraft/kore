import type { Runner } from "../runtime/index.js";
import type { Checked } from "./holding.js";
import { HoldingError } from "./manifest.js";
import { gitFailed, SafeGit } from "./safe-git.js";
import { requireClean } from "./secrets.js";

export interface Built {
  commit: string;
  branch: string;
  worktree: string;
  mergeProblem?: string;
}

const removal = (branch: string, held: string | undefined): string =>
  held === undefined
    ? `Run \`git branch -D ${branch}\` and run this again.`
    : `Keep the work in ${held}, or remove it with \`git worktree remove ${held}\` (add \`--force\` to drop its changes). Then run \`git branch -D ${branch}\` and run this again.`;

export class HoldingBuild {
  private readonly git: SafeGit;

  constructor(
    private readonly runner: Runner,
    private readonly root: string,
    private readonly env: Record<string, string>,
    private readonly index: string,
  ) {
    this.git = new SafeGit(runner, root);
  }

  async diff(checked: Checked): Promise<string> {
    const tree = await this.tree(checked);
    return await this.git.out([
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      "--stat",
      "--patch",
      checked.base,
      tree,
    ]);
  }

  async commit(
    checked: Checked,
    title: string,
    worktree: string,
  ): Promise<Built> {
    const paragraphs = [
      `chore: apply the sandbox result of ${title}`,
      `Refs #${checked.ticket}`,
      `Holding commit: ${checked.commit}`,
    ];
    await requireClean(this.runner, this.root, [
      { where: "The commit message", text: paragraphs.join("\n\n") },
    ]);
    const branch = `holding/ticket-${checked.ticket}`;
    const exists = await this.answers([
      "rev-parse",
      "--verify",
      "--quiet",
      `refs/heads/${branch}`,
    ]);
    const tree = await this.tree(checked);
    if (exists) {
      return await this.resume(checked, tree, branch, worktree);
    }
    const commit = (
      await this.git.out([
        "commit-tree",
        tree,
        "-p",
        checked.base,
        ...paragraphs.flatMap((paragraph) => ["-m", paragraph]),
      ])
    ).trim();
    await this.git.out(["worktree", "add", "-b", branch, worktree, commit]);
    return await this.merge({ commit, branch, worktree });
  }

  private async resume(
    checked: Checked,
    tree: string,
    branch: string,
    worktree: string,
  ): Promise<Built> {
    const log = await this.git.out([
      "log",
      "--format=%H %T %P",
      `--grep=^Holding commit: ${checked.commit}$`,
      `${checked.base}..refs/heads/${branch}`,
    ]);
    const commit = log
      .split("\n")
      .map((line) => line.split(" "))
      .find(
        ([, held, parent]) => held === tree && parent === checked.base,
      )?.[0];
    const held = await this.checkedOutAt(branch);
    if (commit === undefined) {
      throw new HoldingError(
        `The branch ${branch} does not hold this holding commit. ${removal(branch, held)}`,
      );
    }
    if (held === undefined) {
      await this.git.out(["worktree", "add", worktree, branch]);
    }
    const built = { commit, branch, worktree: held ?? worktree };
    const open = ["-C", built.worktree, "rev-parse", "--verify", "--quiet"];
    if (await this.answers([...open, "MERGE_HEAD"])) {
      return {
        ...built,
        mergeProblem: `A merge is open in ${built.worktree}. Resolve it and commit it there.`,
      };
    }
    return await this.merge(built);
  }

  private async merge(built: Built): Promise<Built> {
    const main = await this.mainToMerge(built.branch);
    const ref = `refs/heads/${built.branch}`;
    if (await this.answers(["merge-base", "--is-ancestor", main, ref])) {
      return built;
    }
    const args = ["-C", built.worktree, "merge", "--no-edit", main];
    const done = await this.git.run(args);
    if (done.code === 0) {
      return built;
    }
    if (done.code !== 1) {
      throw gitFailed(args, done);
    }
    return { ...built, mergeProblem: `${done.stdout}${done.stderr}`.trim() };
  }

  private async mainToMerge(branch: string): Promise<string> {
    const key = `branch.${branch}.holdingMain`;
    const recorded = (await this.git.run(["config", "--get", key])).stdout;
    if (recorded.trim() !== "") {
      return recorded.trim();
    }
    const main = (await this.git.out(["rev-parse", "origin/main"])).trim();
    await this.git.out(["config", key, main]);
    return main;
  }

  private async answers(args: string[]): Promise<boolean> {
    const done = await this.git.run(args);
    if (done.code !== 0 && done.code !== 1) {
      throw gitFailed(args, done);
    }
    return done.code === 0;
  }

  private async checkedOutAt(branch: string): Promise<string | undefined> {
    const listed = await this.git.out(["worktree", "list", "--porcelain"]);
    return listed
      .split("\n\n")
      .find((entry) =>
        entry.split("\n").includes(`branch refs/heads/${branch}`),
      )
      ?.split("\n")[0]
      ?.replace("worktree ", "");
  }

  private async tree({ base, entries }: Checked): Promise<string> {
    const env = { ...this.env, GIT_INDEX_FILE: this.index };
    await this.git.out(["read-tree", base], { env });
    for (const entry of entries) {
      if ("deleted" in entry) {
        await this.git.out(
          ["update-index", "--force-remove", "--", entry.path],
          { env },
        );
      }
    }
    for (const entry of entries) {
      if (!("deleted" in entry)) {
        const info = `${entry.mode},${entry.blob},${entry.path}`;
        await this.git.out(["update-index", "--add", "--cacheinfo", info], {
          env,
        });
      }
    }
    return (await this.git.out(["write-tree"], { env })).trim();
  }
}
