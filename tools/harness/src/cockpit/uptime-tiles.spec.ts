import { describe, expect, it, vi } from "vitest";
import { dryRunTilesUptimeOf, postTilesUptimeOf } from "./uptime-tiles.js";

const TILES_URL = "https://undercurrent.example/api/tiles";
const INGEST_URL = "https://undercurrent.example/api/cockpit/snapshots";
const OBSERVED_AT = "2026-12-17T10:00:30.000Z";
const OIDC_ENV = {
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://runner.example/oidc?x=1",
  ACTIONS_ID_TOKEN_REQUEST_TOKEN: "request-token",
  COCKPIT_INGEST_URL: INGEST_URL,
};

function responseOf(status: number, body = ""): Response {
  return new Response(body, { status });
}

function goodTiles(): Response {
  return responseOf(200, '{"seq":9}');
}

function fetchWith(tiles: () => Response | Promise<Response>, ingest = 202) {
  return vi.fn(async (url: string | URL, _init?: RequestInit) => {
    const text = String(url);
    if (text.startsWith("https://runner.example/oidc")) {
      return responseOf(200, '{"value":"oidc-token"}');
    }
    if (text === TILES_URL) {
      return tiles();
    }
    if (text === INGEST_URL) {
      return responseOf(ingest);
    }
    throw new Error(`unexpected request to ${text}`);
  });
}

function ingestBodyOf(fetch: ReturnType<typeof fetchWith>): unknown {
  const ingest = fetch.mock.calls.find(([url]) => String(url) === INGEST_URL);
  const body = ingest?.[1]?.body;
  return JSON.parse(typeof body === "string" ? body : "null");
}

describe("dryRunTilesUptimeOf classifies the tiles check as up after a good try", () => {
  it("prints the field as up, with the minute of the check as its last record", async () => {
    const fetch = fetchWith(goodTiles);

    const outcome = await dryRunTilesUptimeOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      fetch,
    );

    expect(outcome).toEqual({
      ok: true,
      stdout: expect.stringContaining('"state": "up"'),
    });
    expect(JSON.parse(String(outcome.ok && outcome.stdout))).toEqual({
      nonprod: {
        state: "up",
        lastRecord: "2026-12-17T10:00:00Z",
        strip: [],
        worstDay: null,
        deploys: null,
        asOf: OBSERVED_AT,
      },
    });
  });

  it("classifies three bad tries as down, not as up", async () => {
    const fetch = fetchWith(() => responseOf(500));

    const outcome = await dryRunTilesUptimeOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      fetch,
    );

    expect(
      JSON.parse(String(outcome.ok && outcome.stdout)).nonprod,
    ).toMatchObject({
      state: "down",
      lastRecord: "2026-12-17T10:00:00Z",
    });
    expect(fetch.mock.calls.filter(([url]) => url === TILES_URL)).toHaveLength(
      3,
    );
  });

  it("refuses an environment name that is not lowercase, and names the rule", async () => {
    const outcome = await dryRunTilesUptimeOf(
      TILES_URL,
      "Non Prod",
      OBSERVED_AT,
      fetchWith(goodTiles),
    );

    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.stderr.join("")).toContain(
      "lowercase letters",
    );
  });
});

describe("postTilesUptimeOf posts the field through the runner's OIDC identity", () => {
  it("requests the OIDC token for the cockpit audience and posts the field with it", async () => {
    const fetch = fetchWith(goodTiles);

    const outcome = await postTilesUptimeOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      OIDC_ENV,
      fetch,
    );

    expect(outcome).toEqual({
      ok: true,
      stdout: expect.stringContaining("status 202"),
    });
    const ingest = fetch.mock.calls.find(([url]) => String(url) === INGEST_URL);
    expect(ingest?.[1]?.headers).toMatchObject({
      authorization: "Bearer oidc-token",
    });
    expect(ingestBodyOf(fetch)).toMatchObject({
      service: "undercurrent",
      uptime: { nonprod: { state: "up" } },
    });
  });

  it("posts a down field after three bad tries, so the failed check is recorded", async () => {
    const fetch = fetchWith(() => responseOf(502));

    await postTilesUptimeOf(TILES_URL, "nonprod", OBSERVED_AT, OIDC_ENV, fetch);

    expect(ingestBodyOf(fetch)).toMatchObject({
      uptime: { nonprod: { state: "down" } },
    });
  });
});

describe("postTilesUptimeOf refuses to post without its settings", () => {
  it("refuses to post when COCKPIT_INGEST_URL is not set, names it, and makes no request", async () => {
    const fetch = fetchWith(goodTiles);

    const outcome = await postTilesUptimeOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      { ...OIDC_ENV, COCKPIT_INGEST_URL: undefined },
      fetch,
    );

    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.stderr.join("")).toContain(
      "COCKPIT_INGEST_URL is not set",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses to post when the runner gives no OIDC request URL, and posts nothing", async () => {
    const fetch = fetchWith(goodTiles);

    const outcome = await postTilesUptimeOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      { ...OIDC_ENV, ACTIONS_ID_TOKEN_REQUEST_URL: undefined },
      fetch,
    );

    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.stderr.join("")).toContain(
      "ACTIONS_ID_TOKEN_REQUEST_URL is not set",
    );
    expect(fetch).not.toHaveBeenCalledWith(INGEST_URL, expect.anything());
  });

  it("reports a refused post with its status", async () => {
    const outcome = await postTilesUptimeOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      OIDC_ENV,
      fetchWith(goodTiles, 500),
    );

    expect(outcome).toEqual({
      ok: false,
      stderr: [expect.stringContaining("status 500")],
    });
  });
});
