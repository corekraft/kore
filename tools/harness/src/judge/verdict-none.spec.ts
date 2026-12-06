import { describe, expect, it, vi } from "vitest";
import { assess } from "./verdict.js";
import { file } from "./tooling.fixtures.js";

vi.mock("./hints.js", () => ({ clusterFacing: () => false }));

const FIX = "no safety pattern declared; revertable fix proven by its test";

const proven = {
  flagsOutsideLocal: [],
  charterPaths: [],
  clusterFacing: false,
  testChanged: true,
  provenAtBase: true,
  externalPaths: [],
};

const fixFiles = [file("tools/harness/src/judge/declaration.ts")];

const judge = (overrides: Record<string, unknown>) =>
  assess("none", { ...proven, ...overrides }, fixFiles);

describe("assess none: a revertable fix proven by its test matches", () => {
  it("matches when a test change fails at the merge base and nothing else holds", () => {
    expect(judge({})).toMatchObject({
      patternMatches: true,
      clusterFacing: false,
      unverified: [FIX],
    });
    expect(judge({}).patternMismatch).toBeUndefined();
  });
});

describe("assess none: each condition that fails is named", () => {
  it("fails a flag the diff turns on outside local, naming the flag and environment", () => {
    expect(judge({ flagsOutsideLocal: ["event-push in vps"] })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff turns on event-push in vps, which is an activation: a flag on outside local needs a recorded outcome",
    });
  });

  it("fails a change to a charter file, naming the file", () => {
    expect(
      judge({ charterPaths: ["docs/decisions/0215-charter.md"] }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff changes the owner charter (ADR 0222 rule 5): docs/decisions/0215-charter.md",
    });
  });

  it("fails a cluster-facing change", () => {
    expect(judge({ clusterFacing: true })).toMatchObject({
      patternMatches: false,
      patternMismatch: "none, but the diff is cluster-facing",
    });
  });

  it("fails a change with no test change, since no test can prove it", () => {
    expect(judge({ testChanged: false })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff carries no test change that fails at the merge base",
    });
  });

  it("fails a test change that the evidence shows passing at the merge base", () => {
    expect(judge({ provenAtBase: false })).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff carries no test change that fails at the merge base",
    });
  });

  it("fails a change that acts outside the repository, naming its path", () => {
    expect(
      judge({ externalPaths: [".github/workflows/ci.yml"] }),
    ).toMatchObject({
      patternMatches: false,
      patternMismatch:
        "none, but the diff acts outside the repository or cannot be reverted by git revert: .github/workflows/ci.yml",
    });
  });

  it("names every condition that fails in one mismatch", () => {
    const mismatch = assess(
      "none",
      {
        ...proven,
        clusterFacing: true,
        testChanged: false,
        provenAtBase: false,
      },
      fixFiles,
    ).patternMismatch;
    expect(mismatch).toContain("cluster-facing");
    expect(mismatch).toContain("no test change that fails at the merge base");
  });
});
