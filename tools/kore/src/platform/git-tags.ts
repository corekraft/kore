import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export type TagFileReader = (
  tag: string,
  path: string,
) => Promise<string | undefined>;

export interface TagGit {
  currentTag: () => Promise<string | undefined>;
  readAtTag: TagFileReader;
}

async function outputOrAbsent(
  run: () => Promise<{ stdout: string }>,
): Promise<string | undefined> {
  try {
    return (await run()).stdout;
  } catch (error) {
    if (error instanceof CommandError) {
      return undefined;
    }
    throw error;
  }
}

export function tagGit(repository: Repository, runner: Runner): TagGit {
  const options = { cwd: repository.root, capture: true };
  return {
    currentTag: async () => {
      const stdout = await outputOrAbsent(() =>
        runner.run(
          "git",
          ["describe", "--tags", "--exact-match", "HEAD"],
          options,
        ),
      );
      return stdout?.trim() || undefined;
    },
    readAtTag: (tag, path) =>
      outputOrAbsent(() =>
        runner.run("git", ["show", `${tag}:${path}`], options),
      ),
  };
}
