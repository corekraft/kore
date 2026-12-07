import { JudgeError } from "../judge/index.js";
import {
  bundleMainRoot,
  readRepository,
  type CommandContext,
} from "../runtime/index.js";

const REMOTE = /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/;

export type RepositoryMode = "platform" | "app";

export interface RepositoryTarget {
  repo: string;
  mode: RepositoryMode;
  origin: string;
}

function namedRepo(context: CommandContext): string | undefined {
  const flag = readRepository(context.options);
  if (!flag.ok) {
    throw new JudgeError(flag.error);
  }
  return flag.value;
}

export async function originOf({ deps }: CommandContext): Promise<string> {
  const main = await bundleMainRoot(deps);
  if (main === undefined) {
    throw new JudgeError(
      "Cannot find the main checkout from the harness bundle's location, so there is no repository to name. Run the built skills/bin/harness.mjs (mise run harness-build) from inside the repository.",
    );
  }
  const done = await deps.runner.run("git", ["remote", "get-url", "origin"], {
    cwd: main,
  });
  const repo = REMOTE.exec(done.stdout.trim())?.[1];
  if (done.code !== 0 || repo === undefined) {
    throw new JudgeError(
      `The main checkout's origin remote is not a GitHub repository (${done.stdout.trim() || done.stderr.trim() || "no origin"}). Set it with \`git remote set-url origin <url>\`, then rerun.`,
    );
  }
  return repo;
}

export async function repoOf(context: CommandContext): Promise<string> {
  return namedRepo(context) ?? (await originOf(context));
}

export async function appModeOf(context: CommandContext): Promise<boolean> {
  return (
    namedRepo(context) !== undefined && (await targetOf(context)).mode === "app"
  );
}

export async function targetOf(
  context: CommandContext,
): Promise<RepositoryTarget> {
  const named = namedRepo(context);
  const origin = await originOf(context);
  const repo = named ?? origin;
  const mode = repo.toLowerCase() === origin.toLowerCase() ? "platform" : "app";
  return { repo, mode, origin };
}
