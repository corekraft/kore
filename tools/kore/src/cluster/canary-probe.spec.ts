import { afterEach, expect, test, vi } from "vitest";
import { buildCanaryRecord } from "./canary-record.js";
import {
  runCanaryProbe,
  type CanaryProbeFetch,
  type CanaryProbeOptions,
  type CanaryProbeRequest,
  type CanaryProbeResponse,
} from "./canary-probe.js";

vi.mock("./canary-record.js", () => ({
  buildCanaryRecord: vi.fn((observation: unknown) => observation),
}));

const BASE_URL = "https://service.kore.internal/";
const TILES_URL = "https://service.kore.internal/api/tiles";
const INSTANT = new Date("2026-12-06T10:15:42.123Z");
const MINUTE = "2026-12-06T10:15Z";
const MARKER = "#c0ffee";
const PROBE_SNAPSHOT = JSON.stringify({
  seq: 7,
  tiles: [{ x: -1, y: -1, color: MARKER }],
});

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

function reply(
  status: number,
  body = "",
  headers: Record<string, string> = {},
): CanaryProbeResponse {
  return { status, headers: new Headers(headers), text: async () => body };
}

function observationBuilt(): unknown {
  return vi.mocked(buildCanaryRecord).mock.calls.at(-1)?.[0];
}

function hangUntilAborted(
  init: CanaryProbeRequest,
  onAbort?: () => void,
): Promise<never> {
  return new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => {
      onAbort?.();
      reject(init.signal.reason);
    });
  });
}

function hangsOn(call: string, onAbort?: () => void): CanaryProbeFetch {
  return async (url, init) => {
    if (`${init.method} ${url}` === call) {
      await hangUntilAborted(init, onAbort);
    }
    return reply(200);
  };
}

function answersBy(
  page: number,
  write: number,
  read = reply(200, PROBE_SNAPSHOT),
): CanaryProbeFetch {
  return async (url, init) => {
    if (init.method === "POST") {
      return reply(write);
    }
    return url === TILES_URL ? read : reply(page);
  };
}

test("a response with status 200 gives a page result with ok true and status 200", async () => {
  await runCanaryProbe(options(async () => reply(200)));
  expect(observationBuilt()).toMatchObject({
    minute: MINUTE,
    results: { page: { ok: true, status: 200 }, stream: null },
    sequences: [],
    digest: null,
    pod: null,
  });
});

test("a response with status 500 gives page ok false, status null and the error text HTTP 500", async () => {
  await runCanaryProbe(options(answersBy(500, 201)));
  expect(observationBuilt()).toMatchObject({
    results: { page: { ok: false, status: null, error: "HTTP 500" } },
  });
});

test("a thrown error gives page ok false, status null and the error message, with the other fields present", async () => {
  await runCanaryProbe(
    options(async () => {
      throw new Error("connect ECONNREFUSED 10.0.0.7:443");
    }),
  );
  expect(observationBuilt()).toMatchObject({
    results: {
      page: {
        ok: false,
        status: null,
        error: "connect ECONNREFUSED 10.0.0.7:443",
      },
    },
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
  const pending = runCanaryProbe(
    options(hangsOn(`GET ${BASE_URL}`), { timeoutMs: 3_000 }),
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
  const pending = runCanaryProbe(
    options(
      hangsOn(`GET ${BASE_URL}`, () => {
        aborted = true;
      }),
      { timeoutMs: 3_000 },
    ),
  );
  await vi.advanceTimersByTimeAsync(2_999);
  expect(aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(aborted).toBe(true);
});

test("a probe makes three calls in order: the page, the tile write, then the tile read", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(answersBy(200, 201));
  await runCanaryProbe(options(fetch));
  expect(
    fetch.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  ).toEqual([`GET ${BASE_URL}`, `POST ${TILES_URL}`, `GET ${TILES_URL}`]);
});

test("the tile write posts the probe tile at x -1 and y -1 in the marker colour, as JSON", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => reply(201));
  await runCanaryProbe(options(fetch));
  const write = fetch.mock.calls[1]?.[1];
  expect(JSON.parse(write?.body ?? "null")).toEqual({
    x: -1,
    y: -1,
    color: MARKER,
  });
  expect(write?.headers["content-type"]).toBe("application/json");
});

test("the page, the tile write and the tile read send no session cookie", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => reply(201, PROBE_SNAPSHOT));
  await runCanaryProbe(options(fetch));
  expect(fetch.mock.calls).toHaveLength(3);
  for (const [, init] of fetch.mock.calls) {
    const names = Object.keys(init.headers).map((name) => name.toLowerCase());
    expect(names).not.toContain("cookie");
    expect(init.credentials).toBe("omit");
  }
});

test("a tile write that the BFF accepts gives tileWrite ok true with the status of the POST", async () => {
  await runCanaryProbe(options(answersBy(200, 201)));
  expect(observationBuilt()).toMatchObject({
    results: { tileWrite: { ok: true, status: 201 } },
  });
});

test("a tile write answered with HTTP 403 gives tileWrite ok false, status null and the error HTTP 403", async () => {
  await runCanaryProbe(options(answersBy(200, 403)));
  expect(observationBuilt()).toMatchObject({
    results: { tileWrite: { ok: false, status: null, error: "HTTP 403" } },
  });
});

test("a tile write is sent with redirect manual, so a redirect is recorded as a failure and never followed", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(answersBy(200, 302));
  await runCanaryProbe(options(fetch));
  expect(fetch.mock.calls[1]?.[1].redirect).toBe("manual");
  expect(observationBuilt()).toMatchObject({
    results: { tileWrite: { ok: false, status: null, error: "HTTP 302" } },
  });
});

test("a failed page call does not stop the tile write or the tile read", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(answersBy(500, 201));
  await runCanaryProbe(options(fetch));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(observationBuilt()).toMatchObject({
    results: {
      page: { ok: false, status: null, error: "HTTP 500" },
      tileWrite: { ok: true, status: 201 },
      tileRead: { ok: true, status: 200 },
    },
  });
});

test("a tile write that gives no answer within the timeout gives tileWrite ok false with the timeout as its error", async () => {
  vi.useFakeTimers();
  const pending = runCanaryProbe(
    options(hangsOn(`POST ${TILES_URL}`), { timeoutMs: 3_000 }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  await pending;
  expect(observationBuilt()).toMatchObject({
    results: {
      page: { ok: true, status: 200 },
      tileWrite: { ok: false, status: null, error: "no answer within 3000 ms" },
    },
  });
});

test("stream stays null and sequences stays empty until the stream is read", async () => {
  await runCanaryProbe(options(answersBy(200, 201)));
  expect(observationBuilt()).toMatchObject({
    results: { stream: null },
    sequences: [],
  });
});

test("the minute in the record is the UTC minute from the injected clock", async () => {
  await runCanaryProbe(
    options(async () => reply(200), {
      clock: { now: () => new Date("2026-12-31T23:59:59.999Z") },
    }),
  );
  expect(observationBuilt()).toMatchObject({ minute: "2026-12-31T23:59Z" });
});

test("a timeout above 10 seconds is refused before any call is made", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => reply(200));
  await expect(
    runCanaryProbe(options(fetch, { timeoutMs: 10_001 })),
  ).rejects.toThrow(/timeoutMs/);
  expect(fetch).not.toHaveBeenCalled();
});

test("a timeout of zero or less is refused before any call is made", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(async () => reply(200));
  await expect(
    runCanaryProbe(options(fetch, { timeoutMs: 0 })),
  ).rejects.toThrow(/timeoutMs/);
  expect(fetch).not.toHaveBeenCalled();
});
