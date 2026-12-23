import { inClusterApiRequest } from "./backup-freshness-api.js";
import type { ApiRequest } from "./backup-freshness-store.js";
import { refuseForeignRun, startBackupRun } from "./backup-request-job.js";
import {
  type OwnRunCheck,
  serveBackupRequests,
  type StartRun,
} from "./backup-request.js";
import { recordRequestResults } from "./backup-request-result.js";

export const watchIntervalMilliseconds = 30_000;

export interface WatchOptions {
  request: ApiRequest;
  start: StartRun;
  confirmOwn?: OwnRunCheck;
  signal: AbortSignal;
  pause: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  beat?: () => void;
}

export async function watchBackupRequests(
  options: WatchOptions,
): Promise<void> {
  while (!options.signal.aborted) {
    options.beat?.();
    await recordRequestResults({
      request: options.request,
      now: () => new Date(),
    });
    const { served } = await serveBackupRequests({
      request: options.request,
      start: options.start,
      confirmOwn: options.confirmOwn ?? refuseForeignRun,
      signal: options.signal,
    });
    for (const entry of served) {
      if (entry.phase === "Unrecorded") {
        console.error(
          `the backup request ${entry.request} has no result recorded, so the next pass checks it again: ${entry.message}`,
        );
      }
    }
    if (options.signal.aborted) {
      return;
    }
    await options.pause(watchIntervalMilliseconds, options.signal);
  }
}

export function pauseFor(
  milliseconds: number,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, milliseconds);
    signal.addEventListener("abort", finish, { once: true });
  });
}

export function watchRequestsWithin(
  env: NodeJS.ProcessEnv,
  signal: AbortSignal,
  beat: () => void,
): Promise<void> {
  return watchBackupRequests({
    request: inClusterApiRequest(env),
    start: startBackupRun,
    signal,
    pause: pauseFor,
    beat,
  });
}
