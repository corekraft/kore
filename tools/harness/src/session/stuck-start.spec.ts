import { describe, expect, it } from "vitest";
import { STUCK_START_AGE_MS } from "./stuck-start.js";
import { STUCK_START_AGE_MS as RE_EXPORTED } from "./spawn-hc-start.js";

describe("STUCK_START_AGE_MS is the age at which a stuck start frees its name (#2848)", () => {
  it("is ten minutes", () => {
    expect(STUCK_START_AGE_MS).toBe(10 * 60_000);
  });

  it("is the same constant spawn-hc-start re-exports, so the start path and the stuck-start rule read one age", () => {
    expect(RE_EXPORTED).toBe(STUCK_START_AGE_MS);
  });
});
