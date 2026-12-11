import { FlagError, readOverlay } from "../flag/index.js";
import type { CliDeps } from "../runtime/index.js";

export const DEPENDENCY_STORE_FLAG = "worktree-dependency-store";

export async function dependencyStoreOn(
  deps: CliDeps,
  main: string,
): Promise<boolean> {
  try {
    const overlay = await readOverlay(deps.fs, main, "local");
    return overlay.features[DEPENDENCY_STORE_FLAG] === true;
  } catch (error) {
    if (error instanceof FlagError) {
      deps.stderr(
        `${DEPENDENCY_STORE_FLAG} was not read, so the spawn runs npm ci: ${error.message}. Fix the local overlay to use the dependency store.\n`,
      );
      return false;
    }
    throw error;
  }
}
