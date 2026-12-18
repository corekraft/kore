import { watchRequestsWithin } from "./backup-request-watch.js";

export interface StopSource {
  once: (event: "SIGINT" | "SIGTERM", listener: () => void) => unknown;
}

export async function watchRequestsUntilStopped(
  env: NodeJS.ProcessEnv,
  source: StopSource,
): Promise<void> {
  const stop = new AbortController();
  source.once("SIGTERM", () => stop.abort());
  source.once("SIGINT", () => stop.abort());
  await watchRequestsWithin(env, stop.signal);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  watchRequestsUntilStopped(process.env, process)
    .then(() => {
      process.exitCode = 0;
    })
    .catch((error: unknown) => {
      console.error(
        `error: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exitCode = 1;
    });
}
