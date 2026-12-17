import type { Fetch } from "./ingest.js";

export const TILES_TRIES = 3;
export const TILES_TIMEOUT_MS = 5_000;

export type ProbeResult =
  | { ok: true; attempts: number }
  | { ok: false; attempts: number; problem: string };

export async function probeTilesOf(
  url: string,
  fetch: Fetch,
): Promise<ProbeResult> {
  let problem = "no try ran";
  for (let attempt = 1; attempt <= TILES_TRIES; attempt += 1) {
    const failure = await tryOnce(url, fetch);
    if (failure === undefined) {
      return { ok: true, attempts: attempt };
    }
    problem = failure;
  }
  return { ok: false, attempts: TILES_TRIES, problem };
}

async function tryOnce(url: string, fetch: Fetch): Promise<string | undefined> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(TILES_TIMEOUT_MS),
    });
  } catch (error) {
    return `the request failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (response.status !== 200) {
    return `status ${response.status}`;
  }
  const body: unknown = await response.json().catch(() => null);
  const seq = (body as { seq?: unknown } | null)?.seq;
  if (typeof seq !== "number" || !Number.isFinite(seq)) {
    return "the body has no numeric seq";
  }
  return undefined;
}
