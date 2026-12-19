import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";

export type TagFileReader = (
  tag: string,
  path: string,
) => Promise<string | undefined>;

export interface TagGit {
  currentTag: () => Promise<string | undefined>;
  readAtTag: TagFileReader;
  treeClean: () => Promise<boolean>;
}

const absentObject =
  /invalid object name|does not exist in|exists on disk, but not in|no tag exactly matches/;

async function outputOrAbsent(
  root: string,
  run: () => Promise<{ stdout: string }>,
): Promise<string | undefined> {
  try {
    return (await run()).stdout;
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    const stderr = error.result.stderr.trim();
    if (absentObject.test(stderr)) {
      return undefined;
    }
    throw new Error(
      `git could not read ${root}: ${stderr}. To fix: check that ${root} is a git checkout that git can read, then rerun the rollout`,
    );
  }
}

export function tagGit(repository: Repository, runner: Runner): TagGit {
  const root = repository.root;
  const options = { cwd: root, capture: true };
  return {
    currentTag: async () => {
      const stdout = await outputOrAbsent(root, () =>
        runner.run(
          "git",
          ["describe", "--tags", "--exact-match", "HEAD"],
          options,
        ),
      );
      return stdout?.trim() || undefined;
    },
    readAtTag: (tag, path) =>
      outputOrAbsent(root, () =>
        runner.run("git", ["show", `${tag}:${path}`], options),
      ),
    treeClean: async () => {
      const stdout = await outputOrAbsent(root, () =>
        runner.run("git", ["status", "--porcelain"], options),
      );
      return stdout === "";
    },
  };
}
