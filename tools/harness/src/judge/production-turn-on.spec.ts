import { describe, expect, it } from "vitest";
import type { Pattern } from "./declaration.js";
import { hintsOf } from "./precheck-pattern.js";
import {
  apiWith,
  BASE_OVERLAYS,
  FLAG,
  PLATFORM,
  PROD,
  prodAppFlagTurnOn,
  prodFlip,
  REPO,
  unrelated,
  VIEW,
} from "./production-turn-on.fixtures.js";

const PATTERNS: Pattern[] = [
  "none",
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "branch-by-abstraction",
  "expand-contract",
];

describe.each(PATTERNS)(
  "hintsOf %s fails the production turn-on check, naming the pattern",
  (pattern) => {
    it("reads the production overlay from the API and fails on the platform flag turned on", async () => {
      const hints = await hintsOf(pattern, apiWith(), REPO, VIEW, [prodFlip]);
      expect(hints["productionTurnOn"]).toEqual({
        result: "fail",
        detail: expect.stringContaining(
          `${pattern}, but the diff turns on ${PLATFORM} in prod`,
        ),
      });
    });
  },
);

describe("hintsOf fails the production turn-on check on an app flag turned on in production", () => {
  it("names the app flag and the production environment", async () => {
    const hints = await hintsOf(
      "branch-by-abstraction",
      apiWith(),
      REPO,
      VIEW,
      [prodAppFlagTurnOn],
    );
    expect(hints["productionTurnOn"]).toEqual({
      result: "fail",
      detail: expect.stringContaining(`${FLAG} in prod`),
    });
  });
});

describe("hintsOf fails the production turn-on check on an overlay it cannot parse", () => {
  it("names the path of the overlay that has no readable features map", async () => {
    const texts = {
      ...BASE_OVERLAYS,
      [PROD]: '{"name": "prod", "production": true, "features": ',
    };
    const hints = await hintsOf(
      "branch-by-abstraction",
      apiWith(texts),
      REPO,
      VIEW,
      [prodFlip],
    );
    expect(hints["productionTurnOn"]).toEqual({
      result: "fail",
      detail: expect.stringContaining(PROD),
    });
  });
});

describe("hintsOf fails the production turn-on check when the overlay listing cannot be read", () => {
  it("does not stop the run, and names the path it could not read", async () => {
    const hints = await hintsOf(
      "branch-by-abstraction",
      apiWith(BASE_OVERLAYS, new Error("HTTP 500: listing failed")),
      REPO,
      VIEW,
      [prodFlip],
    );
    expect(hints["productionTurnOn"]).toEqual({
      result: "fail",
      detail: expect.stringContaining(
        "infra/environments could not be read, so no production overlay is known: HTTP 500: listing failed. Check that the environment listing reads at the merge base, then rerun the precheck",
      ),
    });
  });
});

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

describe("hintsOf omits the production turn-on check when no flag file changes", () => {
  it("leaves the check absent for branch-by-abstraction", async () => {
    const hints = await hintsOf(
      "branch-by-abstraction",
      apiWith(),
      REPO,
      VIEW,
      [unrelated],
    );
    expect(hints["productionTurnOn"]).toBeUndefined();
  });
});
