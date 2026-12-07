import { afterEach, expect, test, vi } from "vitest";
import { canaryRecordErrors } from "./canary-record.js";
import {
  runCanaryProbe,
  type CanaryProbeFetch,
  type CanaryProbeOptions,
} from "./canary-probe.js";

const BASE_URL = "https://service.kore.internal/";
const INSTANT = new Date("2026-12-06T10:15:42.123Z");
const MINUTE = "2026-12-06T10:15Z";

afterEach(() => {
  vi.useRealTimers();
});

function options(
  fetch: CanaryProbeFetch,
  overrides: Partial<CanaryProbeOptions> = {},
): CanaryProbeOptions {
  return {
    baseUrl: BASE_URL,
    fetch,
    clock: { now: () => INSTANT },
    timeoutMs: 10_000,
    ...overrides,
  };
}

test("a response with status 200 gives a page result with ok true and status 200", async () => {
  const record = await runCanaryProbe(options(async () => ({ status: 200 })));
  expect(record.results.page).toEqual({ ok: true, status: 200 });
  expect(canaryRecordErrors(record)).toEqual([]);
});

test("a response with status 500 gives ok false, status null and the error text HTTP 500", async () => {
  const record = await runCanaryProbe(options(async () => ({ status: 500 })));
  expect(record.results.page).toEqual({
    ok: false,
    status: null,
    error: "HTTP 500",
  });
  expect(canaryRecordErrors(record)).toEqual([]);
});

test("a thrown error gives a record with page ok false, status null and the error text, and the other fields present", async () => {
  const record = await runCanaryProbe(
    options(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.7:443");
    }),
  );
  expect(record).toEqual({
    minute: MINUTE,
    results: {
      page: {
        ok: false,
        status: null,
        error: "connect ECONNREFUSED 10.0.0.7:443",
      },
      tileWrite: null,
      tileRead: null,
      stream: null,
    },
    sequences: [],
    gap: false,
    digest: null,
    pod: null,
  });
  expect(canaryRecordErrors(record)).toEqual([]);
});

test("a call that gives no answer within the injected timeout gives page ok false with the timeout as its error", async () => {
  vi.useFakeTimers();
  const hangUntilAborted: CanaryProbeFetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => {
        reject(init.signal.reason);
      });
    });
  const pending = runCanaryProbe(
    options(hangUntilAborted, { timeoutMs: 3_000 }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  const record = await pending;
  expect(record.results.page).toEqual({
    ok: false,
    status: null,
    error: "no answer within 3000 ms",
  });
});

test("the call is not cut short before the injected timeout has passed", async () => {
  vi.useFakeTimers();
  let aborted = false;
  const hangUntilAborted: CanaryProbeFetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => {
        aborted = true;
        reject(init.signal.reason);
      });
    });
  const pending = runCanaryProbe(
    options(hangUntilAborted, { timeoutMs: 3_000 }),
  );
  await vi.advanceTimersByTimeAsync(2_999);
  expect(aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(aborted).toBe(true);
});

test("the runner makes exactly one HTTP call, to the base URL", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => ({ status: 200 }));
  await runCanaryProbe(options(fetch));
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch.mock.calls[0]?.[0]).toBe(BASE_URL);
});

test("the minute in the record is the UTC minute from the injected clock", async () => {
  const record = await runCanaryProbe(
    options(async () => ({ status: 200 }), {
      clock: { now: () => new Date("2026-12-31T23:59:59.999Z") },
    }),
  );
  expect(record.minute).toBe("2026-12-31T23:59Z");
});

test("tileWrite, tileRead and stream are null, sequences is empty, gap is false, digest and pod are null", async () => {
  const record = await runCanaryProbe(options(async () => ({ status: 200 })));
  expect(record.results.tileWrite).toBeNull();
  expect(record.results.tileRead).toBeNull();
  expect(record.results.stream).toBeNull();
  expect(record.sequences).toEqual([]);
  expect(record.gap).toBe(false);
  expect(record.digest).toBeNull();
  expect(record.pod).toBeNull();
});

test("a timeout above 10 seconds is refused before any call is made", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => ({ status: 200 }));
  await expect(
    runCanaryProbe(options(fetch, { timeoutMs: 10_001 })),
  ).rejects.toThrow(/timeoutMs/);
  expect(fetch).not.toHaveBeenCalled();
});

test("a timeout of zero or less is refused before any call is made", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => ({ status: 200 }));
  await expect(
    runCanaryProbe(options(fetch, { timeoutMs: 0 })),
  ).rejects.toThrow(/timeoutMs/);
  expect(fetch).not.toHaveBeenCalled();
});
