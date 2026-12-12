import { describe, expect, it, vi } from "vitest";
import { publicPathGetter, readStopSwitch } from "../src/host-update/index.js";

describe("the stop switch reader over the public GitHub read", () => {
  it("gives unreadable when the public read fails, and sends no real request", async () => {
    const fetcher = vi.fn(async (): Promise<Response> => {
      throw new TypeError("fetch failed");
    });

    await expect(
      readStopSwitch(publicPathGetter(fetcher), "corekraft/kore"),
    ).resolves.toBe("unreadable");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
