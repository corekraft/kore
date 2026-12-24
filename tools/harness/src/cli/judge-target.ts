export { MARKER_AUTHORS_HELP } from "../marker-author/index.js";
import { JudgeError, originRepoOf } from "../judge/index.js";
import { readRepository, type CommandContext } from "../runtime/index.js";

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
  return originRepoOf(deps);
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
