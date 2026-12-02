import type { Clock } from "../runtime/index.js";
import type { TerminalError, Terminals } from "../terminal/index.js";
import { CHECKS_POLL_MS } from "./pr-checks.js";

export type Pause = (remainingMs: number) => Promise<boolean>;

export function messageOf(error: TerminalError): string {
  const { message, hint } = error.error;
  return hint === undefined ? message : `${message} (${hint})`;
}

export function childrenPause(deps: {
  terminals: Terminals;
  self: string;
  clock: Clock;
}): Pause {
  const reported = new Set<string>();
  return async (remainingMs) => {
    const start = deps.clock.now().getTime();
    for (;;) {
      const left = remainingMs - (deps.clock.now().getTime() - start);
      if (left <= 0) {
        return true;
      }
      const waited = await deps.terminals.wait(
        { children: "any", of: deps.self },
        Math.min(left, CHECKS_POLL_MS),
      );
      if ("error" in waited) {
        if (waited.error.kind === "timeout" || waited.error.kind === "woke") {
          return deps.clock.now().getTime() - start >= remainingMs;
        }
        throw new Error(messageOf(waited));
      }
      const news = waited.finished.filter((t) => !reported.has(t.id));
      for (const terminal of news) {
        reported.add(terminal.id);
      }
      if (news.length > 0) {
        return false;
      }
    }
  };
}

export function pollPause(clock: Clock): Pause {
  return async (remainingMs) => {
    if (remainingMs < CHECKS_POLL_MS) {
      return true;
    }
    await clock.sleep(CHECKS_POLL_MS);
    return false;
  };
}
