import { describe, expect, it } from "vitest";
import type { ChangedFile } from "./diff.js";
import type { Pattern } from "./declaration.js";
import { hintsOf } from "./precheck-pattern.js";
import {
  apiWith,
  localFlagEntered,
  PLATFORM,
  prodAppFlagTurnOn,
  prodFlip,
  REPO,
  unrelated,
  VIEW,
} from "./production-turn-on.fixtures.js";
import { assess } from "./verdict.js";

const FORMS: [string, Pattern, ChangedFile[], boolean][] = [
  [
    "a platform flag turned on in production, under branch-by-abstraction",
    "branch-by-abstraction",
    [prodFlip],
    true,
  ],
  [
    "an app flag turned on in production, under expand-contract",
    "expand-contract",
    [prodAppFlagTurnOn],
    true,
  ],
  [
    "a platform flag turned on in production, under dark-launched",
    "dark-launched",
    [prodFlip],
    false,
  ],
  [
    "a flag entered off in local and a platform flag turned on in production, under feature-flagged",
    "feature-flagged",
    [localFlagEntered, prodFlip],
    false,
  ],
];

describe.each(FORMS)("pattern-match for %s", (_, pattern, files, matches) => {
  it("keeps the parent commit's result, and only the production turn-on item fails", async () => {
    const hints = await hintsOf(pattern, apiWith(), REPO, VIEW, files);
    expect(assess(pattern, hints, files).patternMatches).toBe(matches);
    expect(hints["productionTurnOn"]).toMatchObject({ result: "fail" });
  });
});

describe("the precheck reads no overlay for a pattern other than feature-flagged or none when the diff changes no flag file", () => {
  it.each(["branch-by-abstraction", "dark-launched"] as const)(
    "reads no environment under %s for a diff that changes no flag file",
    async (pattern) => {
      const reads: string[] = [];
      const api = apiWith();
      const recording = async (args: readonly string[]) => {
        reads.push(args.join(" "));
        return api(args);
      };
      const hints = await hintsOf(pattern, recording, REPO, VIEW, [unrelated]);
      expect(
        reads.filter((call) => call.includes("infra/environments")),
      ).toEqual([]);
      expect(hints["productionTurnOn"]).toBeUndefined();
    },
  );
});

describe("pattern-match under feature-flagged keeps the parent commit's refusal text", () => {
  it("names the turn-on with the feature-flagged wording of the parent commit", async () => {
    const files = [localFlagEntered, prodFlip];
    const hints = await hintsOf(
      "feature-flagged",
      apiWith(),
      REPO,
      VIEW,
      files,
    );
    expect(assess("feature-flagged", hints, files).patternMismatch).toContain(
      `feature-flagged, but the diff turns on ${PLATFORM} in prod`,
    );
  });
});
