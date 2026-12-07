import {
  buildCanaryRecord,
  type CanaryRecord,
  type CanaryResult,
} from "./canary-record.js";

export interface CanaryProbeResponse {
  status: number;
}

export type CanaryProbeFetch = (
  url: string,
  init: { signal: AbortSignal },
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

async function probePage(options: CanaryProbeOptions): Promise<CanaryResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`no answer within ${options.timeoutMs} ms`));
  }, options.timeoutMs);
  try {
    const response = await options.fetch(options.baseUrl, {
      signal: controller.signal,
    });
    return isSuccessStatus(response.status)
      ? { ok: true, status: response.status }
      : { ok: false, status: null, error: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, status: null, error: errorText(error) };
  } finally {
    clearTimeout(timer);
  }
}

export async function runCanaryProbe(
  options: CanaryProbeOptions,
): Promise<CanaryRecord> {
  checkTimeout(options.timeoutMs);
  const minute = utcMinuteOf(options.clock.now());
  const page = await probePage(options);
  return buildCanaryRecord({
    minute,
    results: { page, tileWrite: null, tileRead: null, stream: null },
    sequences: [],
    digest: null,
    pod: null,
  });
}
