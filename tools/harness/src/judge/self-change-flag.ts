import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { LIGHT_PATH_FLAG } from "./light-path.js";

export const LOOP_SELF_CHANGE_FLAG = "loop-self-change";

const ENVIRONMENT = "local";

const OVERLAY = `infra/environments/${ENVIRONMENT}/environment.yaml`;

async function read(
  fs: FileSystem,
  root: string,
  flag: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[flag] === true;
}

export async function localFlagOn(
  fs: FileSystem,
  root: string,
  flag: string,
): Promise<boolean> {
  try {
    return await read(fs, root, flag);
  } catch (error) {
    const restore = `Restore ${OVERLAY} in the main checkout to its last readable version, then rerun the command.`;
    if (error instanceof FlagError) {
      throw new JudgeError(
        `The ${flag} flag cannot be read from the local overlay: ${error.message}. ${restore}`,
      );
    }
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (typeof code !== "string") {
      throw error;
    }
    throw new JudgeError(
      `The ${flag} flag cannot be read: ${root}/${OVERLAY} cannot be read (${code}). ${restore}`,
    );
  }
}

export function loopSelfChangeOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  return localFlagOn(fs, root, LOOP_SELF_CHANGE_FLAG);
}

export function lightPathOn(fs: FileSystem, root: string): Promise<boolean> {
  return localFlagOn(fs, root, LIGHT_PATH_FLAG);
}
