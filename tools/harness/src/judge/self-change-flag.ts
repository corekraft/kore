import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export const LOOP_SELF_CHANGE_FLAG = "loop-self-change";

const ENVIRONMENT = "local";

async function read(fs: FileSystem, root: string): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[LOOP_SELF_CHANGE_FLAG] === true;
}

export async function loopSelfChangeOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  try {
    return await read(fs, root);
  } catch (error) {
    if (!(error instanceof FlagError)) {
      throw error;
    }
    throw new JudgeError(
      `The ${LOOP_SELF_CHANGE_FLAG} flag cannot be read from the local overlay: ${error.message}`,
    );
  }
}
