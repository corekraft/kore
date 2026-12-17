import { describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";
import { tilesCheckOf } from "./uptime-tiles.js";

const TILES_URL = "https://undercurrent.example/api/tiles";
const OBSERVED_AT = "2026-12-17T10:00:30.000Z";

function fetchReturning(status: number, body = '{"seq":9}') {
  return vi.fn<Fetch>(async () => new Response(body, { status }));
}

describe("tilesCheckOf classifies the tiles route as up after a good try", () => {
  it("gives an up field whose last record is the minute of the check, and no problem", async () => {
    const fetch = fetchReturning(200);

    const check = await tilesCheckOf(TILES_URL, "nonprod", OBSERVED_AT, fetch);

    expect(check).toEqual({
      ok: true,
      environment: "nonprod",
      problem: null,
      field: {
        state: "up",
        lastRecord: "2026-12-17T10:00:00Z",
        strip: [],
        worstDay: null,
        deploys: null,
        asOf: OBSERVED_AT,
      },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("tilesCheckOf classifies three bad tries as a down field, and names the last problem", () => {
  it("gives a down field and a problem that names the tries and the last status", async () => {
    const fetch = fetchReturning(503);

    const check = await tilesCheckOf(TILES_URL, "nonprod", OBSERVED_AT, fetch);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(check).toMatchObject({
      ok: true,
      problem: "The tiles check failed 3 tries. The last try: status 503.",
      field: { state: "down", lastRecord: "2026-12-17T10:00:00Z" },
    });
  });

  it("never turns a failed check into an up field", async () => {
    const check = await tilesCheckOf(
      TILES_URL,
      "nonprod",
      OBSERVED_AT,
      fetchReturning(200, "not json"),
    );

    expect(check).toMatchObject({ ok: true, field: { state: "down" } });
  });
});

describe("tilesCheckOf refuses an environment name that is not lowercase", () => {
  it("names the rule, and makes no request", async () => {
    const fetch = fetchReturning(200);

    const check = await tilesCheckOf(TILES_URL, "Non Prod", OBSERVED_AT, fetch);

    expect(check.ok).toBe(false);
    expect(!check.ok && check.stderr.join("")).toContain("lowercase letters");
    expect(fetch).not.toHaveBeenCalled();
  });
});
