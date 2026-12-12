import {
  buildCanaryRecord,
  type CanaryRecord,
  type CanaryResult,
} from "./canary-record.js";

export interface CanaryProbeRequest {
  signal: AbortSignal;
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: string;
  credentials: "omit";
  redirect?: "manual";
}

export interface CanaryProbeResponse {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export type CanaryProbeFetch = (
  url: string,
  init: CanaryProbeRequest,
) => Promise<CanaryProbeResponse>;

export interface CanaryProbeClock {
  now(): Date;
}

export interface CanaryProbeOptions {
  baseUrl: string;
  fetch: CanaryProbeFetch;
  clock: CanaryProbeClock;
  timeoutMs: number;
}

const MAX_TIMEOUT_MS = 10_000;
const PROBE_CELL = -1;
const PROBE_COLOR = "#c0ffee";
const POD_HEADER = "X-Kore-Pod";
const DIGEST_HEADER = "X-Kore-Digest";

interface TileReadOutcome {
  result: CanaryResult;
  pod: string | null;
  digest: string | null;
}

const utcMinuteOf = (instant: Date): string =>
  `${instant.toISOString().slice(0, 16)}Z`;

const isSuccessStatus = (status: number): boolean =>
  status >= 200 && status < 300;

function checkTimeout(timeoutMs: number): void {
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs <= 0 ||
    timeoutMs > MAX_TIMEOUT_MS
  ) {
    throw new Error(
      `canary probe: timeoutMs must be a whole number of milliseconds from 1 to ${MAX_TIMEOUT_MS}, got ${timeoutMs}. Set a timeout of at most 10 seconds for the Service page call. No call was made`,
    );
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) {
    const cause = error.cause;
    return cause instanceof Error && cause.message.length > 0
      ? `${error.message}: ${cause.message}`
      : error.message;
  }
  const text = String(error);
  return text.length > 0 ? text : "request failed without a message";
}

function failure(error: unknown): CanaryResult {
  return { ok: false, status: null, error: errorText(error) };
}

function resultFromStatus(status: number): CanaryResult {
  return isSuccessStatus(status)
    ? { ok: true, status }
    : { ok: false, status: null, error: `HTTP ${status}` };
}

async function withTimeout<T>(
  timeoutMs: number,
  call: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`no answer within ${timeoutMs} ms`));
  }, timeoutMs);
  try {
    return await call(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function answered(
  run: () => Promise<CanaryResult>,
): Promise<CanaryResult> {
  try {
    return await run();
  } catch (error) {
    return failure(error);
  }
}

const tilesUrl = (baseUrl: string): string =>
  new URL("/api/tiles", baseUrl).href;

function probePage(options: CanaryProbeOptions): Promise<CanaryResult> {
  return answered(() =>
    withTimeout(options.timeoutMs, async (signal) => {
      const response = await options.fetch(options.baseUrl, {
        signal,
        method: "GET",
        headers: {},
        credentials: "omit",
      });
      return resultFromStatus(response.status);
    }),
  );
}

function probeTileWrite(options: CanaryProbeOptions): Promise<CanaryResult> {
  const body = JSON.stringify({
    x: PROBE_CELL,
    y: PROBE_CELL,
    color: PROBE_COLOR,
  });
  return answered(() =>
    withTimeout(options.timeoutMs, async (signal) => {
      const response = await options.fetch(tilesUrl(options.baseUrl), {
        signal,
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        credentials: "omit",
        redirect: "manual",
      });
      return resultFromStatus(response.status);
    }),
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isProbeTile = (tile: unknown): boolean =>
  isRecord(tile) &&
  tile.x === PROBE_CELL &&
  tile.y === PROBE_CELL &&
  tile.color === PROBE_COLOR;

const holdsProbeTile = (snapshot: unknown): boolean =>
  isRecord(snapshot) &&
  Array.isArray(snapshot.tiles) &&
  snapshot.tiles.some(isProbeTile);

const headerValue = (
  response: CanaryProbeResponse,
  name: string,
): string | null => response.headers.get(name) || null;

async function snapshotResult(
  response: CanaryProbeResponse,
): Promise<CanaryResult> {
  if (!isSuccessStatus(response.status)) {
    return resultFromStatus(response.status);
  }
  const snapshot: unknown = JSON.parse(await response.text());
  return holdsProbeTile(snapshot)
    ? { ok: true, status: response.status }
    : {
        ok: false,
        status: null,
        error: `the probe tile at x -1 and y -1 in colour ${PROBE_COLOR} is not in the tile snapshot`,
      };
}

function probeTileRead(options: CanaryProbeOptions): Promise<TileReadOutcome> {
  return withTimeout(options.timeoutMs, async (signal) => {
    const response = await options.fetch(tilesUrl(options.baseUrl), {
      signal,
      method: "GET",
      headers: {},
      credentials: "omit",
    });
    return {
      result: await snapshotResult(response),
      pod: headerValue(response, POD_HEADER),
      digest: headerValue(response, DIGEST_HEADER),
    };
  }).catch((error: unknown) => ({
    result: failure(error),
    pod: null,
    digest: null,
  }));
}

export async function runCanaryProbe(
  options: CanaryProbeOptions,
): Promise<CanaryRecord> {
  checkTimeout(options.timeoutMs);
  const minute = utcMinuteOf(options.clock.now());
  const page = await probePage(options);
  const tileWrite = await probeTileWrite(options);
  const tileRead = await probeTileRead(options);
  return buildCanaryRecord({
    minute,
    results: { page, tileWrite, tileRead: tileRead.result, stream: null },
    sequences: [],
    digest: tileRead.digest,
    pod: tileRead.pod,
  });
}
