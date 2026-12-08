import type { RunResult, Runner } from "../runtime/index.js";

export const READ_WAITS_MS: readonly number[] = [5_000, 20_000, 60_000];

const SERVER_ERROR = /\bHTTP (500|502|503|504)\b/;

function isRetryable(command: string, done: RunResult): boolean {
  return command === "gh" && done.code !== 0 && SERVER_ERROR.test(done.stderr);
}

export function retryingRunner(
  inner: Runner,
  sleep: (ms: number) => Promise<void>,
  waits: readonly number[] = READ_WAITS_MS,
): Runner {
  return {
    run: async (command, args, options) => {
      let done = await inner.run(command, args, options);
      for (const wait of waits) {
        if (!isRetryable(command, done)) {
          break;
        }
        await sleep(wait);
        done = await inner.run(command, args, options);
      }
      return done;
    },
  };
}
