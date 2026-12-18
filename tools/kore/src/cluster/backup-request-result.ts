import type { ApiRequest } from "./backup-freshness-store.js";
import type { ServedRequest } from "./backup-request.js";

export interface ResultOptions {
  request: ApiRequest;
  now: () => Date;
}

export async function recordRequestResults(
  _options: ResultOptions,
): Promise<ServedRequest[]> {
  throw new Error("recordRequestResults is not written yet");
}
