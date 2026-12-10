import type { Clock } from "../runtime/index.js";
import { CHECKS_POLL_MS } from "./pr-checks.js";

export type Pause = (remainingMs: number) => Promise<boolean>;

export function pollPause(clock: Clock): Pause {
  return async (remainingMs) => {
    if (remainingMs < CHECKS_POLL_MS) {
      return true;
    }
    await clock.sleep(CHECKS_POLL_MS);
    return false;
  };
}
