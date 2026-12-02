import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export async function git(
  repository: Repository,
  runner: Runner,
  args: string[],
): Promise<string> {
  const { stdout } = await runner.run("git", args, {
    cwd: repository.root,
    capture: true,
  });
  return stdout.trim();
}

export async function koreRepositoryURL(
  repository: Repository,
  runner: Runner,
  needed: string,
): Promise<string> {
  const repoURL = await git(repository, runner, [
    "remote",
    "get-url",
    "origin",
  ]);
  if (!repoURL.startsWith("https://")) {
    throw new Error(
      `the git origin ${repoURL} is not an https URL, which ${needed}; set origin to the https URL of the repository`,
    );
  }
  return repoURL;
}
