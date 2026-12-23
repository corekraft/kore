import type { Runner } from "../runtime/index.js";
import type { Checked } from "./holding.js";
import { HoldingError } from "./manifest.js";
import { gitFailed, SafeGit } from "./safe-git.js";

export interface Built {
  commit: string;
  branch: string;
  worktree: string;
  mergeProblem?: string;
}

export class HoldingBuild {
  private readonly git: SafeGit;

  constructor(
    runner: Runner,
    root: string,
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

  async commit(checked: Checked, worktree: string): Promise<Built> {
    const branch = `holding/ticket-${checked.ticket}`;
    await this.unused(branch, worktree);
    const tree = await this.tree(checked);
    const commit = (
      await this.git.out([
        "commit-tree",
        tree,
        "-p",
        checked.base,
        "-m",
        `chore: apply the result of sandbox ticket ${checked.ticket}`,
        "-m",
        `Holding commit: ${checked.commit}`,
      ])
    ).trim();
    await this.git.out(["worktree", "add", "-b", branch, worktree, commit]);
    const merged = await this.git.run([
      "-C",
      worktree,
      "merge",
      "--no-edit",
      "origin/main",
    ]);
    return {
      commit,
      branch,
      worktree,
      ...(merged.code === 0
        ? {}
        : { mergeProblem: `${merged.stdout}${merged.stderr}`.trim() }),
    };
  }

  private async unused(branch: string, worktree: string): Promise<void> {
    const args = ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`];
    const done = await this.git.run(args);
    if (done.code === 0) {
      throw new HoldingError(
        `The branch ${branch} is left from an earlier run. Remove it with \`git worktree remove ${worktree}\` and \`git branch -D ${branch}\`, then run this again.`,
      );
    }
    if (done.code !== 1) {
      throw gitFailed(args, done);
    }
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
