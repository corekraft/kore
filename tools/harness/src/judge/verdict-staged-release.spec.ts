import { describe, expect, it } from "vitest";
import { file } from "./tooling.fixtures.js";
import { assess } from "./verdict.js";

const RELEASE = "infra/environments/nonprod/services/undercurrent.release.json";
const FILES = [file(RELEASE)];

describe("assess staged-release matches the diff and body that the check accepts", () => {
  it("matches a staged-release diff the check accepts", () => {
    const verdict = assess(
      "staged-release",
      { stagedRelease: { ok: true } },
      FILES,
    );
    expect(verdict.patternMatches).toBe(true);
    expect(verdict.patternMismatch).toBeUndefined();
  });

  it("refuses a staged-release diff the check rejects, with the check's reason after the pattern name", () => {
    const verdict = assess(
      "staged-release",
      {
        stagedRelease: {
          ok: false,
          reason:
            "the diff changes apps/x/Main.kt, which is not a release file",
        },
      },
      FILES,
    );
    expect(verdict.patternMatches).toBe(false);
    expect(verdict.patternMismatch).toBe(
      "staged-release, but the diff changes apps/x/Main.kt, which is not a release file",
    );
  });

  it("refuses a staged-release declaration the judge read no check for, failing closed", () => {
    expect(assess("staged-release", {}, FILES).patternMismatch).toBe(
      "staged-release, but the judge read no release check for this body. Rerun the precheck, then report the missing check to the owner",
    );
  });

  it("states that the judge did not rerun the prod render, even when the check passes", () => {
    expect(
      assess("staged-release", { stagedRelease: { ok: true } }, FILES)
        .unverified,
    ).toContain(
      "the prod render line is the writer's own, not rerun by the judge",
    );
  });
});
