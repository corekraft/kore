import type { Runner } from "../runtime/index.js";

export const CALL_LIMIT_MS = 60_000;
export const TIMED_OUT = 124;

export function limitedRunner(runner: Runner): Runner {
  return {
    run: (command, args, options) =>
      runner.run(command, args, { timeoutMs: CALL_LIMIT_MS, ...options }),
  };
}
