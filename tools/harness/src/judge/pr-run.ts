import type { CommandContext } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export function fixFor(rerun: string): string {
  return `Check \`gh auth status\` and the PR number, then rerun \`${rerun}\`.`;
}

export const PRECHECK = "harness judge precheck <pr>";
export const FIX = fixFor(PRECHECK);

export async function run(
  { deps }: CommandContext,
  root: string,
  args: readonly string[],
  pr: number,
  fix = FIX,
): Promise<string> {
  const done = await deps.runner.run("gh", args, { cwd: root });
  if (done.code !== 0) {
    throw new JudgeError(
      `gh ${args.slice(0, 2).join(" ")} failed for PR #${pr}: ${done.stderr.trim()}. ${fix}`,
    );
  }
  return done.stdout;
}

export async function gh(
  context: CommandContext,
  root: string,
  repo: string,
  args: readonly string[],
  pr: number,
): Promise<string> {
  return run(context, root, [...args, "--repo", repo], pr);
}
