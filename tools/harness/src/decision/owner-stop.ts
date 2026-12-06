import { environments, readOverlay } from "../flag/index.js";
import { isTaggedComment } from "../ledger/index.js";
import type { FileSystem } from "../runtime/index.js";

export const OWNER_STOP_FLAG = "loop-owner-stop";

const ENVIRONMENT = "local";
const HOLD_ALL = /^hold\s+all[.!]?$/i;
const RESUME = /^resume[.!]?$/i;

export interface StopComment {
  readonly login: string;
  readonly body: string;
  readonly at: string;
  readonly url: string;
}

export interface StandingHold {
  readonly at: string;
  readonly url: string;
}

export async function loopOwnerStopOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[OWNER_STOP_FLAG] === true;
}

export function standingHoldOf(
  comments: readonly StopComment[],
  owner: string,
): StandingHold | undefined {
  const inOrder = comments
    .filter(
      (comment) => comment.login === owner && !isTaggedComment(comment.body),
    )
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let standing: StandingHold | undefined;
  for (const { body, at, url } of inOrder) {
    const text = body.trim();
    if (HOLD_ALL.test(text)) {
      standing = { at, url };
    } else if (RESUME.test(text)) {
      standing = undefined;
    }
  }
  return standing;
}
