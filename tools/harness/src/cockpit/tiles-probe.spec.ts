import { describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";
import { probeTilesOf, TILES_TIMEOUT_MS, TILES_TRIES } from "./tiles-probe.js";

const TILES_URL = "https://undercurrent.example/api/tiles";

function responseOf(status: number, body: string): Response {
  return new Response(body, { status });
}

describe("probeTilesOf reads the tiles route with three tries and a five second timeout", () => {
  it("makes three tries and five seconds of timeout the fixed budget", () => {
    expect(TILES_TRIES).toBe(3);
    expect(TILES_TIMEOUT_MS).toBe(5_000);
  });

  it("gives every try an abort signal, so a try cannot hang past the timeout", async () => {
    const fetch = vi.fn<Fetch>(async () => responseOf(200, '{"seq":7}'));

    await probeTilesOf(TILES_URL, fetch);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(TILES_URL);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("gives a failed check when three tries in a row are bad", async () => {
    const fetch = vi.fn<Fetch>(async () => responseOf(503, ""));

    const result = await probeTilesOf(TILES_URL, fetch);

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(result).toEqual({
      ok: false,
      attempts: 3,
      problem: "status 503",
    });
  });

  it("gives a good check after one good try, and stops there", async () => {
    const fetch = vi.fn<Fetch>(async () => responseOf(200, '{"seq":42}'));

    const result = await probeTilesOf(TILES_URL, fetch);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ ok: true, attempts: 1 });
  });

  it("gives a good check when the first two tries fail and the third succeeds", async () => {
    const fetch = vi
      .fn<Fetch>()
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce(responseOf(500, ""))
      .mockResolvedValueOnce(responseOf(200, '{"seq":3}'));

    const result = await probeTilesOf(TILES_URL, fetch);

    expect(result).toEqual({ ok: true, attempts: 3 });
  });

  it("counts a 200 whose body has no numeric seq as a bad try", async () => {
    const fetch = vi.fn(async () => responseOf(200, '{"seq":"seven"}'));

    const result = await probeTilesOf(TILES_URL, fetch);

    expect(result).toEqual({
      ok: false,
      attempts: 3,
      problem: "the body has no numeric seq",
    });
  });

  it("counts a body that is not JSON as a bad try", async () => {
    const fetch = vi.fn(async () => responseOf(200, "<html>"));

    const result = await probeTilesOf(TILES_URL, fetch);

    expect(result.ok).toBe(false);
  });

  it("names the network error of the last try when every try throws", async () => {
    const fetch = vi.fn(async () => {
      throw new Error("The operation was aborted due to timeout");
    });

    const result = await probeTilesOf(TILES_URL, fetch);

    expect(result).toEqual({
      ok: false,
      attempts: 3,
      problem: "the request failed: The operation was aborted due to timeout",
    });
  });
});
