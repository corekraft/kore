import { describe, expect, it } from "vitest";
import { hintsOf } from "./precheck-pattern.js";
import {
  apiWith,
  BASE_OVERLAYS,
  prodFlip,
  REPO,
  VIEW,
} from "./production-turn-on.fixtures.js";

describe("hintsOf feature-flagged keeps its read error on a failed overlay listing", () => {
  it("still stops the run with the read error", async () => {
    await expect(
      hintsOf(
        "feature-flagged",
        apiWith(BASE_OVERLAYS, new Error("HTTP 500: listing failed")),
        REPO,
        VIEW,
        [prodFlip],
      ),
    ).rejects.toThrow("listing failed");
  });
});
