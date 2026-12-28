import { environments, readOverlay } from "../flag/index.js";
import { JudgeError } from "../judge/index.js";
import type { FileSystem } from "../runtime/index.js";

export const FROM_RESULT_FLAG = "pr-from-result";

const ENVIRONMENT = "local";

export async function requireFromResultFlag(
  fs: FileSystem,
  root: string,
): Promise<void> {
  if (!(await fromResultOn(fs, root))) {
    throw new JudgeError(
      "The flag pr-from-result is off, so nothing was read or changed; run harness flag progress to see the flags.",
    );
  }
}

export async function fromResultOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[FROM_RESULT_FLAG] === true;
}
