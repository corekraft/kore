import type { CliDeps } from "../runtime/index.js";
import { RulesetError } from "./declared.js";

export async function withLock<T>(
  deps: CliDeps,
  repo: string,
  action: () => Promise<T>,
): Promise<T> {
  const path = `${await deps.root()}/.kore/state/locks/ruleset-${repo.replace(/[^A-Za-z0-9._-]/g, "-")}.lock`;
  try {
    await deps.fs.createFile(
      path,
      JSON.stringify({ since: deps.clock.now().toISOString() }),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      throw error;
    }
    throw new RulesetError(
      `Another ruleset sync holds the lock for ${repo}: ${path}. Wait for it to finish, then rerun. If no sync is running, delete that file, then rerun.`,
    );
  }
  try {
    return await action();
  } finally {
    await deps.fs.remove(path);
  }
}
