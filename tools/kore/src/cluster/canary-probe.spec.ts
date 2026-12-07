import { afterEach, expect, test, vi } from "vitest";
import { buildCanaryRecord } from "./canary-record.js";
import {
  runCanaryProbe,
  type CanaryProbeFetch,
  type CanaryProbeOptions,
} from "./canary-probe.js";

vi.mock("./canary-record.js", () => ({
  buildCanaryRecord: vi.fn((observation: unknown) => observation),
}));

const BASE_URL = "https://service.kore.internal/";
const INSTANT = new Date("2026-12-06T10:15:42.123Z");
const MINUTE = "2026-12-06T10:15Z";
const NOT_RUN = { tileWrite: null, tileRead: null, stream: null };

afterEach(() => {
  vi.clearAllMocks();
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

function observationBuilt(): unknown {
  return vi.mocked(buildCanaryRecord).mock.calls.at(-1)?.[0];
}

test("a response with status 200 gives a page result with ok true and status 200", async () => {
  await runCanaryProbe(options(async () => ({ status: 200 })));
  expect(observationBuilt()).toEqual({
    minute: MINUTE,
    results: { page: { ok: true, status: 200 }, ...NOT_RUN },
    sequences: [],
    digest: null,
    pod: null,
  });
});

test("a response with status 500 gives ok false, status null and the error text HTTP 500", async () => {
  await runCanaryProbe(options(async () => ({ status: 500 })));
  expect(observationBuilt()).toEqual({
    minute: MINUTE,
    results: {
      page: { ok: false, status: null, error: "HTTP 500" },
      ...NOT_RUN,
    },
    sequences: [],
    digest: null,
    pod: null,
  });
});

test("a thrown error gives page ok false, status null and the error message, with the other fields present", async () => {
  await runCanaryProbe(
    options(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.7:443");
    }),
  );
  expect(observationBuilt()).toEqual({
    minute: MINUTE,
    results: {
      page: {
        ok: false,
        status: null,
        error: "connect ECONNREFUSED 10.0.0.7:443",
      },
      ...NOT_RUN,
    },
    sequences: [],
    digest: null,
    pod: null,
  });
});

test("a fetch failure keeps the reason in its cause, so the error text names the refused connection", async () => {
  await runCanaryProbe(
    options(async () => {
      throw new TypeError("fetch failed", {
        cause: new Error("connect ECONNREFUSED 10.0.0.7:443"),
      });
    }),
  );
  expect(vi.mocked(buildCanaryRecord).mock.calls.at(-1)?.[0]).toMatchObject({
    results: {
      page: {
        ok: false,
        status: null,
        error: "fetch failed: connect ECONNREFUSED 10.0.0.7:443",
      },
    },
  });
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
  await pending;
  expect(observationBuilt()).toMatchObject({
    results: {
      page: { ok: false, status: null, error: "no answer within 3000 ms" },
    },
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
  await runCanaryProbe(
    options(async () => ({ status: 200 }), {
      clock: { now: () => new Date("2026-12-31T23:59:59.999Z") },
    }),
  );
  expect(observationBuilt()).toMatchObject({ minute: "2026-12-31T23:59Z" });
});

test("tileWrite, tileRead and stream are null, sequences is empty, digest and pod are null", async () => {
  await runCanaryProbe(options(async () => ({ status: 200 })));
  expect(observationBuilt()).toMatchObject({
    results: NOT_RUN,
    sequences: [],
    digest: null,
    pod: null,
  });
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
