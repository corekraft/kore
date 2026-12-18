import type { ApiRequest } from "./backup-freshness-store.js";
import type { StartRun } from "./backup-request.js";

export interface WatchOptions {
  request: ApiRequest;
  start: StartRun;
  signal: AbortSignal;
  pause: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

export async function watchBackupRequests(
  _options: WatchOptions,
): Promise<void> {}
