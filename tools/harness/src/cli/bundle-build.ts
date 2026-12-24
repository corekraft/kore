import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { JudgeError } from "../judge/index.js";
import {
  withoutGitEnv,
  type Command,
  type CommandContext,
  type CommandHelp,
  type CliDeps,
  type Runner,
} from "../runtime/index.js";
import { failed } from "./judge-shared.js";

const BUNDLE_FILES = [
  "skills/bin/harness.mjs",
  "skills/bin/hook-client.mjs",
  "skills/bin/host-update.mjs",
];

export interface BundleBuildPorts {
  runner: Pick<Runner, "run">;
  env: Readonly<Record<string, string | undefined>>;
  scratch(): Promise<string>;
  stdout(text: string): void;
}

export interface BundleBuilt {
  head: string;
  bundle: string;
}

export class BundleBuild {
  constructor(private readonly ports: BundleBuildPorts) {}

  async run(worktree: string): Promise<BundleBuilt> {
    const status = await this.git(worktree, ["status", "--porcelain"]);
    if (status !== "") {
      throw new JudgeError(
        `The worktree at ${worktree} has uncommitted changes, so no harness bundle is built for it. Commit or remove them, then rerun \`harness bundle build --worktree ${worktree}\`.`,
      );
    }
    const head = await this.git(worktree, ["rev-parse", "HEAD"]);
    const base = await this.git(worktree, [
      "merge-base",
      "HEAD",
      "origin/main",
    ]);
    const claude = await this.diff(worktree, base, ".claude");
    if (claude !== "") {
      throw new JudgeError(
        `This head changes .claude against main (${claude.split("\n").join(", ")}), so the Reviewer would read its own definition from it. Hold this head for owner-main: report blocked to your lead, and build no bundle.`,
      );
    }
    if ((await this.diff(worktree, base, "tools/harness")) === "") {
      await this.compile(worktree, worktree);
      return this.built(worktree, head, head);
    }
    const scratch = await this.ports.scratch();
    await this.git(worktree, ["worktree", "add", "--detach", scratch, base]);
    try {
      await this.compile(scratch, worktree);
    } finally {
      await this.git(worktree, ["worktree", "remove", "--force", scratch]);
    }
    return this.built(worktree, head, base);
  }

  private built(worktree: string, head: string, bundle: string): BundleBuilt {
    this.ports.stdout(
      `Built the harness bundle in ${worktree}: worktree HEAD ${head}, bundle commit ${bundle}.\n`,
    );
    return { head, bundle };
  }

  private async diff(
    worktree: string,
    base: string,
    path: string,
  ): Promise<string> {
    return this.git(worktree, [
      "diff",
      "--name-only",
      base,
      "HEAD",
      "--",
      path,
    ]);
  }

  private async compile(source: string, worktree: string): Promise<void> {
    const tools = join(source, "tools/harness");
    await this.step("npm", ["ci", "--prefix", tools], source, worktree);
    await this.step(
      "node",
      [
        join(tools, "build.mjs"),
        ...BUNDLE_FILES.map((file) => join(worktree, file)),
      ],
      source,
      worktree,
    );
  }

  private async step(
    command: string,
    args: string[],
    source: string,
    worktree: string,
  ): Promise<void> {
    const done = await this.ports.runner.run(command, args, {
      cwd: source,
      env: withoutGitEnv(this.ports.env),
    });
    if (done.code !== 0) {
      throw new JudgeError(
        `The harness bundle did not build in ${source}: ${done.stderr.trim()}. Fix that, then rerun \`harness bundle build --worktree ${worktree}\`.`,
      );
    }
  }

  private async git(worktree: string, args: string[]): Promise<string> {
    const done = await this.ports.runner.run("git", args, {
      cwd: worktree,
      env: withoutGitEnv(this.ports.env),
    });
    if (done.code !== 0) {
      throw new JudgeError(
        `git ${args[0]} failed in ${worktree}: ${done.stderr.trim()}. Check the worktree path and that origin/main is fetched, then rerun \`harness bundle build --worktree ${worktree}\`.`,
      );
    }
    return done.stdout.trim();
  }
}

const buildHelp: CommandHelp = {
  purpose:
    "Builds the harness bundle skills/bin/harness.mjs for one worktree, so the Reviewer of its head reads the harness of main: the worktree's own tools/harness when the head leaves it as main has it, else the merge base's version in a scratch checkout that is removed after the build.",
  when: "The lead of the product runs it from its own terminal when session spawn refuses a Reviewer or writer with a bundle that is older than the worktree's sources.",
  whenNot:
    "A writer never runs it, since the bundle holds the guard of that writer. A worktree with uncommitted changes, or a head that changes .claude against main, is refused: that head is held for owner-main.",
  flags: {
    worktree:
      "The worktree whose bundle to build, a path to a checkout with its HEAD on the branch under review. Required.",
  },
  examples: [
    {
      command: "harness bundle build --worktree .claude/worktrees/fix-x",
      shows:
        "the worktree HEAD and the bundle commit, after the bundle is rebuilt in that worktree",
    },
  ],
  exits: [
    { code: 0, meaning: "the bundle was built and its commits were printed" },
    {
      code: 1,
      meaning:
        "the worktree has uncommitted changes, the head changes .claude, git failed, or the build failed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "writes skills/bin/harness.mjs, hook-client.mjs and host-update.mjs in the worktree, and runs npm ci in the worktree or in a scratch checkout of the merge base. Creates and removes that scratch checkout with git worktree. Reads no feature flag.",
  },
  seeAlso: ["session spawn", "review run"],
};

async function run(context: CommandContext): Promise<number> {
  const worktree = context.options["worktree"];
  const deps: CliDeps = context.deps;
  if (typeof worktree !== "string") {
    return failed(
      context,
      new JudgeError(
        "harness bundle build needs --worktree <path>, the worktree whose bundle to build. Run `harness bundle build --worktree <path>`.",
      ),
    );
  }
  try {
    await new BundleBuild({
      runner: deps.runner,
      env: deps.env,
      scratch: () => mkdtemp(join(tmpdir(), "harness-bundle-")),
      stdout: (text) => deps.stdout(text),
    }).run(resolve(deps.cwd, worktree));
    return 0;
  } catch (error) {
    return failed(context, error);
  }
}

export const bundleBuildCommand: Command = {
  summary:
    "Builds the harness bundle for a worktree's head, so its Reviewer reads main's harness.",
  options: { worktree: "string" },
  help: buildHelp,
  run,
};

export const bundleCommands = { build: bundleBuildCommand };
