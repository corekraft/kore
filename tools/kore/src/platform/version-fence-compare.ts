import { featureEnabled, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { git } from "./kore-repository.js";
import { errorMessage } from "./probe.js";

export const platformUpVersionFenceFlag = "platform-up-version-fence";

export async function requireRecordedAncestor(
  repository: Repository,
  runner: Runner,
  recorded: string,
): Promise<void> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return;
  }
  await fetchMain(repository, runner, recorded);
  const head = await readHead(repository, runner, recorded);
  await requireKnownCommit(repository, runner, recorded);
  await requireAncestor(repository, runner, recorded, head);
}

async function fetchMain(
  repository: Repository,
  runner: Runner,
  recorded: string,
): Promise<void> {
  try {
    await git(repository, runner, ["fetch", "origin", "main"]);
  } catch (error) {
    throw new Error(
      `git fetch origin main failed: ${errorMessage(error)}. The version fence cannot compare this checkout with the recorded commit ${recorded}. Fetch main with git fetch origin main, then rerun platform up.`,
    );
  }
}

async function readHead(
  repository: Repository,
  runner: Runner,
  recorded: string,
): Promise<string> {
  try {
    return await git(repository, runner, ["rev-parse", "HEAD"]);
  } catch (error) {
    throw new Error(
      `git could not read the head of this checkout to compare it with the recorded commit ${recorded}: ${errorMessage(error)}. Fetch main with git fetch origin main, then rerun platform up.`,
    );
  }
}

async function requireKnownCommit(
  repository: Repository,
  runner: Runner,
  recorded: string,
): Promise<void> {
  try {
    await git(repository, runner, ["cat-file", "-e", `${recorded}^{commit}`]);
  } catch (error) {
    if (isUnknownObject(error)) {
      throw new Error(
        `the recorded commit ${recorded} of ${repository.environment.kubeContext} is not in the history after git fetch origin main. Fetch main again, or rerun from a checkout at or after ${recorded}, then rerun platform up.`,
      );
    }
    throw new Error(
      `git could not check the recorded commit ${recorded}: ${errorMessage(error)}. Fetch main with git fetch origin main, then rerun platform up.`,
    );
  }
}

function isUnknownObject(error: unknown): boolean {
  return (
    error instanceof CommandError &&
    error.result.code === 128 &&
    /Not a valid object name|bad object/.test(error.result.stderr)
  );
}

async function requireAncestor(
  repository: Repository,
  runner: Runner,
  recorded: string,
  head: string,
): Promise<void> {
  try {
    await git(repository, runner, [
      "merge-base",
      "--is-ancestor",
      recorded,
      head,
    ]);
  } catch (error) {
    if (error instanceof CommandError && error.result.code === 1) {
      throw new Error(
        `this checkout is at ${head}, which is older than ${recorded}, the commit that ${repository.environment.name} records as applied. platform up refuses it, so it does not roll ${repository.environment.name} back. Fetch main with git fetch origin main, then rerun platform up from a checkout at or after ${recorded}.`,
      );
    }
    throw new Error(
      `git could not compare the recorded commit ${recorded} with ${head}: ${errorMessage(error)}. Fetch main with git fetch origin main, then rerun platform up.`,
    );
  }
}
