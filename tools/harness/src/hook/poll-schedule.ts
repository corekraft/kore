// Whether a session start may skip its background ledger poll (#2408). With the poll-schedule flag on
// in the local overlay, one scheduled poller keeps the shared ledger fresh, so a session start skips
// its own poll while the last successful scheduled poll is under ten minutes old. A one-shot poll
// stamps nothing (#2459). With the flag off, or with no fresh stamp, every start polls as it always
// has. Every failure reads as "poll", so the session start never depends on it.
import { readSharedPollStamp } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";

export const POLL_SCHEDULE_FLAG = "poll-schedule";

/** A stamp younger than this means a scheduled poll ran lately enough to skip the session's own. */
export const FRESH_MS = 10 * 60_000;

/**
 * Whether the session start skips its background poll: the flag is on and the shared ledger's last
 * stamp is under FRESH_MS old. A stamp dated after now is not trusted, so a skewed clock still polls.
 */
export async function skipFreshPoll(deps: CliDeps): Promise<boolean> {
  try {
    const root = await mainRoot(deps);
    if (
      root === undefined ||
      !(await localFlagOn(deps.fs, root, POLL_SCHEDULE_FLAG))
    ) {
      return false;
    }
    const stamp = await readSharedPollStamp(deps.fs, root);
    if (stamp === undefined) {
      return false;
    }
    const age = deps.clock.now().getTime() - stamp.getTime();
    return age >= 0 && age < FRESH_MS;
  } catch {
    return false;
  }
}
