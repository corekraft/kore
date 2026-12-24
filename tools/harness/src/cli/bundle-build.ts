import { realpathSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix, resolve } from "node:path";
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

const DEFINITIONS = [".claude", ".mcp.json"];
const RULES = [":(glob)**/AGENTS.md", ":(glob)**/CLAUDE.md"];

function physical(path: string): string {
  try {
    return realpathSync(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return path;
    }
    throw error;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export interface BundleBuildPorts {
  runner: Pick<Runner, "run">;
  env: Readonly<Record<string, string | undefined>>;
  scratch(): Promise<string>;
  discard(path: string): Promise<void>;
  stdout(text: string): void;
}

export interface BundleBuilt {
  head: string;
  bundle: string;
  rules: string[];
}

export class BundleBuild {
  constructor(private readonly ports: BundleBuildPorts) {}

  async run(worktree: string): Promise<BundleBuilt> {
    await this.refuseSubfolder(worktree);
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
    for (const path of DEFINITIONS) {
      await this.refuseChanged(worktree, base, path);
    }
    for (const folder of await this.linkedFolders(worktree, base)) {
      await this.refuseChanged(worktree, base, folder);
    }
    const rules = await this.changed(worktree, base, RULES);
    const ruleFiles = rules === "" ? [] : rules.split("\n");
    if (ruleFiles.length > 0) {
      this.ports.stdout(
        `This head changes ${ruleFiles.join(", ")} against main, so the Reviewer reads the rules of the head.\n`,
      );
    }
    await this.buildInScratch(worktree, base);
    this.ports.stdout(
      `Built the harness bundle in ${worktree}: worktree HEAD ${head}, bundle commit ${base}.\n`,
    );
    return { head, bundle: base, rules: ruleFiles };
  }

  private async refuseSubfolder(worktree: string): Promise<void> {
    const top = await this.git(worktree, ["rev-parse", "--show-toplevel"]);
    if (physical(worktree) !== physical(top)) {
      throw new JudgeError(
        `${worktree} is inside the checkout at ${top}, not its root. The build compares paths from the root, so it would miss a changed definition. Run \`harness bundle build --worktree ${top}\`.`,
      );
    }
  }

  private async makeScratch(worktree: string): Promise<string> {
    try {
      return await this.ports.scratch();
    } catch (error) {
      throw new JudgeError(
        `Could not make the scratch folder for the build: ${messageOf(error)}. Check that the temporary folder is writable, then rerun \`harness bundle build --worktree ${worktree}\`.`,
      );
    }
  }

  private async buildInScratch(worktree: string, base: string): Promise<void> {
    const scratch = await this.makeScratch(worktree);
    const fix = `Run \`git worktree prune\`, remove the scratch folder ${scratch}, then rerun \`harness bundle build --worktree ${worktree}\`.`;
    try {
      await this.git(
        worktree,
        ["worktree", "add", "--detach", scratch, base],
        `Run \`git worktree prune\`, then rerun \`harness bundle build --worktree ${worktree}\`.`,
      );
    } catch (error) {
      await this.ports
        .discard(scratch)
        .catch((cleanup: unknown) =>
          this.ports.stdout(
            `The scratch folder ${scratch} was left behind, since it could not be removed: ${messageOf(cleanup)}. Remove it, then rerun \`harness bundle build --worktree ${worktree}\`.\n`,
          ),
        );
      throw error;
    }
    try {
      await this.compile(scratch, worktree, base);
    } catch (error) {
      await this.remove(worktree, scratch, fix).catch((cleanup: unknown) =>
        this.ports.stdout(`${messageOf(cleanup)}\n`),
      );
      throw error;
    }
    await this.remove(worktree, scratch, fix);
  }

  private remove(worktree: string, scratch: string, fix: string) {
    return this.git(worktree, ["worktree", "remove", "--force", scratch], fix);
  }

  private async refuseChanged(
    worktree: string,
    base: string,
    path: string,
  ): Promise<void> {
    const changed = await this.changed(worktree, base, [path]);
    if (changed !== "") {
      throw new JudgeError(
        `This head changes ${path} against main (${changed.split("\n").join(", ")}), so the Reviewer would read its own definition from it. Hold this head and ask owner-main; build no bundle.`,
      );
    }
  }

  private async linkedFolders(
    worktree: string,
    base: string,
  ): Promise<string[]> {
    const listing = await this.git(worktree, [
      "ls-tree",
      "-r",
      base,
      "--",
      ".claude",
    ]);
    const folders = new Set<string>();
    for (const row of listing.split("\n")) {
      const [meta = "", path = ""] = row.split("\t");
      if (!meta.startsWith("120000 ")) {
        continue;
      }
      const sha = meta.split(" ")[2] ?? "";
      const target = await this.git(worktree, ["cat-file", "blob", sha]);
      folders.add(posix.join(posix.dirname(path), target).split("/")[0] ?? "");
    }
    return [...folders];
  }

  private changed(worktree: string, base: string, paths: string[]) {
    return this.git(worktree, [
      "diff",
      "--name-only",
      base,
      "HEAD",
      "--",
      ...paths,
    ]);
  }

  private async compile(
    source: string,
    worktree: string,
    base: string,
  ): Promise<void> {
    const tools = join(source, "tools/harness");
    await this.step("npm", ["ci", "--prefix", tools], source, worktree, base);
    await this.step(
      "node",
      [
        join(tools, "build.mjs"),
        ...BUNDLE_FILES.map((file) => join(worktree, file)),
      ],
      source,
      worktree,
      base,
    );
  }

  private async step(
    command: string,
    args: string[],
    source: string,
    worktree: string,
    base: string,
  ): Promise<void> {
    const done = await this.ports.runner.run(command, args, {
      cwd: source,
      env: withoutGitEnv(this.ports.env),
    });
    if (done.code !== 0) {
      const detail = done.stderr.trim() || `exit code ${done.code}`;
      throw new JudgeError(
        command === "npm"
          ? `The harness of the merge base ${base} did not build: ${detail}. Check that npm can reach its registry, then rerun \`harness bundle build --worktree ${worktree}\`.`
          : `The harness of main at ${base} does not build: ${detail}. Fix the cause shown, then rerun \`harness bundle build --worktree ${worktree}\`. Report this to owner-main with this error.`,
      );
    }
  }

  private async git(
    worktree: string,
    args: string[],
    fix = `Check the worktree path and that origin/main is fetched, then rerun \`harness bundle build --worktree ${worktree}\`.`,
  ): Promise<string> {
    const done = await this.ports.runner.run("git", args, {
      cwd: worktree,
      env: withoutGitEnv(this.ports.env),
    });
    if (done.code !== 0) {
      throw new JudgeError(
        `git ${args[0]} failed in ${worktree}: ${done.stderr.trim() || `exit code ${done.code}`}. ${fix}`,
      );
    }
    return done.stdout.trim();
  }
}

const buildHelp: CommandHelp = {
  purpose:
    "Builds the harness bundle skills/bin/harness.mjs for one worktree from the merge base's harness, in a scratch checkout that is removed after the build. The bundle commit it prints is the merge base. session spawn does not yet take this bundle for a head that changes tools/harness, because its Reviewer check still compares the bundle with HEAD; that check is a later change. With --json, the result is one object with head, bundle and rules, where rules lists the changed AGENTS.md or CLAUDE.md files, an empty list when none changed.",
  when: "The lead of the product runs it from its own terminal when session spawn refuses a Reviewer or writer with a bundle that is older than the worktree's sources.",
  whenNot:
    "A writer never runs it, since the bundle holds the guard of that writer. A worktree with uncommitted changes, or a head that changes .claude, .mcp.json, or a folder that a .claude symlink points to, against main, is refused: that head is held for owner-main.",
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
        "the worktree has uncommitted changes, the head changes .claude, .mcp.json, or a folder that a .claude symlink points to, git failed, or the build failed",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "writes skills/bin/harness.mjs, hook-client.mjs, host-update.mjs and the guard bundle skills/bin/harness-guard.mjs in the worktree. Runs npm ci and the build in a scratch checkout of the merge base, never in the worktree, and creates and removes that scratch checkout with git worktree. Reads no feature flag.",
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
    const built = await new BundleBuild({
      runner: deps.runner,
      env: deps.env,
      scratch: () => mkdtemp(join(tmpdir(), "harness-bundle-")),
      discard: (path) => rm(path, { recursive: true, force: true }),
      stdout: (text) => (context.json ? deps.stderr(text) : deps.stdout(text)),
    }).run(resolve(deps.cwd, worktree));
    if (context.json) {
      deps.stdout(`${JSON.stringify(built)}\n`);
    }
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
