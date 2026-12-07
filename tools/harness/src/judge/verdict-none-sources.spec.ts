import { describe, expect, it, vi } from "vitest";
import { assess } from "./verdict.js";
import { file } from "./tooling.fixtures.js";

vi.mock("./hints.js", () => ({ clusterFacing: () => false }));
vi.mock("./none-evidence.js", () => ({ isFixTitle: () => true }));

const proven = {
  flagsOutsideLocal: [],
  charterPaths: [],
  clusterFacing: false,
  testChanged: true,
  provenAtBase: true,
  externalPaths: [],
  addedSourceFiles: [],
  uncheckedFiles: [],
  unreadableOverlays: [],
  title: "fix(harness): stop the declaration gate",
  closedIssues: [{ ref: "corekraft/kore#3431", own: true, labels: ["bug"] }],
};

const fixFiles = [file("tools/harness/src/judge/declaration.ts")];

describe("assess none: a flag source that cannot be read is a refusal, not no flag", () => {
  it("refuses a none whose flag constants file cannot be read, and names it", () => {
    expect(
      assess(
        "none",
        {
          ...proven,
          unreadableFlagSources: ["tools/kore/src/config/features.ts"],
        },
        fixFiles,
      ),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the flag source tools/kore/src/config/features.ts could not be read, so the flags it names are unknown. Check that it exists at the merge base, then rerun the precheck",
    });
  });

  it("matches a none when every flag source can be read", () => {
    expect(
      assess("none", { ...proven, unreadableFlagSources: [] }, fixFiles)
        .patternMatches,
    ).toBe(true);
  });
});
