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
const INSTANT = new Date("2026-12-31T23:59:59.999Z");
const MINUTE = "2026-12-31T23:59Z";
const MARKER = "#1f6feb";
const POD = "service-page-7d9f-x2";
const DIGEST = `sha256:${"a".repeat(64)}`;
const PROBE_TILE = { x: -1, y: -1, color: MARKER };
const SNAPSHOT = { seq: 1, tiles: [PROBE_TILE] };

type Handler = (init: CanaryProbeRequest) => Promise<CanaryProbeResponse>;

interface Handlers {
  page: Handler;
  write: Handler;
  read: Handler;
}

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

function answer(
  status: number,
  body?: unknown,
  headers: Record<string, string> = {},
): CanaryProbeResponse {
  const lowered = new Map(
    Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]),
  );
  return {
    status,
    headers: { get: (name) => lowered.get(name.toLowerCase()) ?? null },
    json: async () => {
      if (body === "not json") {
        throw new SyntaxError("Unexpected token '<' is not valid JSON");
      }
      return body;
    },
  };
}

const HEALTHY: Handlers = {
  page: async () => answer(200),
  write: async () => answer(201),
  read: async () =>
    answer(200, SNAPSHOT, { "X-Kore-Pod": POD, "X-Kore-Digest": DIGEST }),
};

const hangUntilAborted: Handler = (init) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener("abort", () => {
      reject(init.signal.reason);
    });
  });

function routed(overrides: Partial<Handlers> = {}): CanaryProbeFetch {
  const table = { ...HEALTHY, ...overrides };
  return async (url, init) => {
    if (url === BASE_URL && init.method === "GET") {
      return table.page(init);
    }
    if (url === TILES_URL && init.method === "POST") {
      return table.write(init);
    }
    if (url === TILES_URL && init.method === "GET") {
      return table.read(init);
    }
    throw new Error(`unexpected call ${init.method} ${url}`);
  };
}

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

function requestAt(
  calls: readonly Parameters<CanaryProbeFetch>[],
  index: number,
): CanaryProbeRequest {
  const init = calls[index]?.[1];
  if (init === undefined) {
    throw new Error(`the probe made no call number ${index}`);
  }
  return init;
}

test("a response with status 200 gives a page result with ok true and status 200", async () => {
  await runCanaryProbe(options(routed()));
  expect(observationBuilt()).toMatchObject({
    minute: MINUTE,
    results: { page: { ok: true, status: 200 } },
    sequences: [],
  });
});

test("a fetch failure keeps the reason in its cause, so the error text names the refused connection", async () => {
  await runCanaryProbe(
    options(
      routed({
        page: async () => {
          throw new TypeError("fetch failed", {
            cause: new Error("connect ECONNREFUSED 10.0.0.7:443"),
          });
        },
      }),
    ),
  );
  expect(observationBuilt()).toMatchObject({
    results: {
      page: {
        ok: false,
        status: null,
        error: "fetch failed: connect ECONNREFUSED 10.0.0.7:443",
      },
    },
  });
});

test("a call that gives no answer within the injected timeout gives its result ok false with the timeout as its error", async () => {
  vi.useFakeTimers();
  const pending = runCanaryProbe(
    options(routed({ page: hangUntilAborted }), { timeoutMs: 3_000 }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  await pending;
  expect(observationBuilt()).toMatchObject({
    results: {
      page: { ok: false, status: null, error: "no answer within 3000 ms" },
    },
  });
});

test("a call is not cut short before the injected timeout has passed", async () => {
  vi.useFakeTimers();
  let aborted = false;
  const flagAbort: Handler = (init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => {
        aborted = true;
        reject(init.signal.reason);
      });
    });
  const pending = runCanaryProbe(
    options(routed({ page: flagAbort }), { timeoutMs: 3_000 }),
  );
  await vi.advanceTimersByTimeAsync(2_999);
  expect(aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(aborted).toBe(true);
});

test("a probe makes three calls in order: the page, then the tile write, then the tile read", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(routed());
  await runCanaryProbe(options(fetch));
  expect(
    fetch.mock.calls.map(([url, init]) => `${init.method} ${url}`),
  ).toEqual([`GET ${BASE_URL}`, `POST ${TILES_URL}`, `GET ${TILES_URL}`]);
});

test("the tile write posts the probe tile at x -1 and y -1 in the marker colour, as JSON", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(routed());
  await runCanaryProbe(options(fetch));
  const write = requestAt(fetch.mock.calls, 1);
  expect(JSON.parse(write.body ?? "null")).toEqual(PROBE_TILE);
  expect(write.headers["content-type"]).toBe("application/json");
});

test("the tile write and the tile read send no session cookie", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(routed());
  await runCanaryProbe(options(fetch));
  for (const index of [1, 2]) {
    const request = requestAt(fetch.mock.calls, index);
    const names = Object.keys(request.headers).map((name) =>
      name.toLowerCase(),
    );
    expect(names).not.toContain("cookie");
    expect(request.credentials).toBe("omit");
  }
});

test("a tile write answered with HTTP 403 gives tileWrite ok false, status null and the error HTTP 403", async () => {
  await runCanaryProbe(options(routed({ write: async () => answer(403) })));
  expect(observationBuilt()).toMatchObject({
    results: { tileWrite: { ok: false, status: null, error: "HTTP 403" } },
  });
});

test.each([
  [
    "lacks the probe tile",
    async () => answer(200, { seq: 1, tiles: [] }),
    "the probe tile at x -1, y -1 is not in the snapshot of GET /api/tiles",
  ],
  [
    "holds another colour at the probe cell",
    async () =>
      answer(200, { seq: 2, tiles: [{ x: -1, y: -1, color: "#000000" }] }),
    "the probe tile at x -1, y -1 is not in the snapshot of GET /api/tiles",
  ],
  ["is answered with HTTP 503", async () => answer(503), "HTTP 503"],
  [
    "is not JSON",
    async () => answer(200, "not json"),
    "GET /api/tiles did not answer with JSON",
  ],
])(
  "a tile read whose snapshot %s gives tileRead ok false with an actionable error",
  async (_case, read, error) => {
    await runCanaryProbe(options(routed({ read })));
    expect(observationBuilt()).toMatchObject({
      results: {
        tileRead: {
          ok: false,
          status: null,
          error: expect.stringContaining(error),
        },
      },
    });
  },
);

test.each([
  [
    "a pod and a digest",
    { "X-Kore-Pod": POD, "X-Kore-Digest": DIGEST },
    { pod: POD, digest: DIGEST },
  ],
  ["a missing header", {}, { pod: null, digest: null }],
  [
    "an empty header, which the BFF sends when a value is unset",
    { "X-Kore-Pod": "", "X-Kore-Digest": "" },
    { pod: null, digest: null },
  ],
  [
    "a digest that is not a sha256 digest, so the record still validates",
    { "X-Kore-Pod": POD, "X-Kore-Digest": "unknown" },
    { pod: POD, digest: null },
  ],
])(
  "the record takes pod and digest from the tile read headers, given %s",
  async (_case, headers, expected) => {
    await runCanaryProbe(
      options(routed({ read: async () => answer(200, SNAPSHOT, headers) })),
    );
    expect(observationBuilt()).toMatchObject(expected);
  },
);

test("a failed page call does not stop the tile calls", async () => {
  const fetch = vi.fn<CanaryProbeFetch>(
    routed({ page: async () => answer(500) }),
  );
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

test("a tile write that gives no answer within the timeout gives tileWrite ok false, and the tile read still runs", async () => {
  vi.useFakeTimers();
  const pending = runCanaryProbe(
    options(routed({ write: hangUntilAborted }), { timeoutMs: 3_000 }),
  );
  await vi.advanceTimersByTimeAsync(3_000);
  await pending;
  expect(observationBuilt()).toMatchObject({
    results: {
      tileWrite: { ok: false, status: null, error: "no answer within 3000 ms" },
      tileRead: { ok: true, status: 200 },
    },
  });
});

test.each([10_001, 0])(
  "a timeout of %i milliseconds is refused before any call is made",
  async (timeoutMs) => {
    const fetch = vi.fn<CanaryProbeFetch>(routed());
    await expect(runCanaryProbe(options(fetch, { timeoutMs }))).rejects.toThrow(
      /timeoutMs/,
    );
    expect(fetch).not.toHaveBeenCalled();
  },
);
