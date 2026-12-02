import { readSharedPollStamp } from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { localFlagOn } from "./guard-local-flag.js";

export const POLL_SCHEDULE_FLAG = "poll-schedule";

export const FRESH_MS = 10 * 60_000;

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
