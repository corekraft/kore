import { afterEach, expect, test, vi } from "vitest";
import { buildCanaryRecord } from "./canary-record.js";
import {
  runCanaryProbe,
  type CanaryProbeFetch,
  type CanaryProbeOptions,
  type CanaryProbeResponse,
} from "./canary-probe.js";

vi.mock("./canary-record.js", () => ({
  buildCanaryRecord: vi.fn((observation: unknown) => observation),
}));

const BASE_URL = "https://service.kore.internal/";
const TILES_URL = "https://service.kore.internal/api/tiles";
const INSTANT = new Date("2026-12-06T10:15:42.123Z");
const MARKER = "#c0ffee";
const DIGEST = `sha256:${"a".repeat(64)}`;
const PROBE_SNAPSHOT = JSON.stringify({
  seq: 7,
  tiles: [{ x: -1, y: -1, color: MARKER }],
});
const SNAPSHOT_WITHOUT_PROBE = JSON.stringify({
  seq: 7,
  tiles: [{ x: 3, y: 4, color: "#1f6feb" }],
});

afterEach(() => {
  vi.clearAllMocks();
});

function options(fetch: CanaryProbeFetch): CanaryProbeOptions {
  return {
    baseUrl: BASE_URL,
    fetch,
    clock: { now: () => INSTANT },
    timeoutMs: 10_000,
  };
}

function reply(
  status: number,
  body = "",
  headers: Record<string, string> = {},
): CanaryProbeResponse {
  return { status, headers: new Headers(headers), text: async () => body };
}

function answersBy(read: CanaryProbeResponse): CanaryProbeFetch {
  return async (url, init) => {
    if (init.method === "POST") {
      return reply(201);
    }
    return url === TILES_URL ? read : reply(200);
  };
}

function observationBuilt(): unknown {
  return vi.mocked(buildCanaryRecord).mock.calls.at(-1)?.[0];
}

test("a tile read whose snapshot holds the probe tile gives tileRead ok true with the status of the GET", async () => {
  await runCanaryProbe(options(answersBy(reply(200, PROBE_SNAPSHOT))));
  expect(observationBuilt()).toMatchObject({
    results: { tileRead: { ok: true, status: 200 } },
  });
});

test("a tile read whose snapshot lacks the probe tile gives tileRead ok false, status null and an error that names the probe tile", async () => {
  await runCanaryProbe(options(answersBy(reply(200, SNAPSHOT_WITHOUT_PROBE))));
  expect(observationBuilt()).toMatchObject({
    results: {
      tileRead: {
        ok: false,
        status: null,
        error: expect.stringContaining("is not in the tile snapshot"),
      },
    },
  });
});

test("a tile read answered with HTTP 500 gives tileRead ok false, status null and the error HTTP 500", async () => {
  await runCanaryProbe(options(answersBy(reply(500))));
  expect(observationBuilt()).toMatchObject({
    results: { tileRead: { ok: false, status: null, error: "HTTP 500" } },
  });
});

test("the record takes pod and digest from the tile read headers", async () => {
  await runCanaryProbe(
    options(
      answersBy(
        reply(200, PROBE_SNAPSHOT, {
          "X-Kore-Pod": "service-page-7f9",
          "X-Kore-Digest": DIGEST,
        }),
      ),
    ),
  );
  expect(observationBuilt()).toMatchObject({
    pod: "service-page-7f9",
    digest: DIGEST,
  });
});

test("a tile read with no pod or digest header gives pod and digest null", async () => {
  await runCanaryProbe(options(answersBy(reply(200, PROBE_SNAPSHOT))));
  expect(observationBuilt()).toMatchObject({ pod: null, digest: null });
});
