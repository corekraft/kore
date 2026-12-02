import { describe, expect, it } from "vitest";
import { mapLimited } from "./map-limited.js";

describe("mapLimited runs an async step over items, a few at a time", () => {
  it("returns the results in the order of the items", async () => {
    const results = await mapLimited([3, 1, 2], 2, async (n) => n * 10);
    expect(results).toEqual([30, 10, 20]);
  });

  it("never has more steps in flight than the limit", async () => {
    let inFlight = 0;
    let peak = 0;
    await mapLimited(
      Array.from({ length: 50 }, (_, i) => i),
      4,
      async () => {
        inFlight++;
        peak = Math.max(peak, inFlight);
        await Promise.resolve();
        inFlight--;
      },
    );
    expect(peak).toBe(4);
  });

  it("rejects with the first failure and starts no step after it", async () => {
    const started: number[] = [];
    await expect(
      mapLimited([1, 2, 3, 4, 5, 6], 1, async (n) => {
        started.push(n);
        if (n === 2) {
          throw new Error("boom");
        }
        return n;
      }),
    ).rejects.toThrow("boom");
    expect(started).toEqual([1, 2]);
  });

  it("returns no results for no items", async () => {
    expect(await mapLimited([], 4, async (n: number) => n)).toEqual([]);
  });
});
