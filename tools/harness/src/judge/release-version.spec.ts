import { describe, expect, it } from "vitest";
import { proveVersion } from "./release-version.js";
import { CHORE, FEAT, commit, refusalOf } from "./release-support.js";

const refusal = (
  next: string,
  commits = [CHORE, FEAT],
  patchForFeature = false,
  old = "0.51.0",
) => refusalOf(() => proveVersion(commits, { old, next }, patchForFeature));

const FIX = commit("f1f1f1f1", "fix(canary): stop the leak (#4)");

const gives = (next: string, expected: string) => ({
  rule: 9,
  reason: `the new version is ${next}; the commits and the config give ${expected}`,
});

describe("rule 9, the new version", () => {
  it("gives a feat a minor bump", () => {
    expect(refusal("0.52.0")).toBeUndefined();
    expect(refusal("0.51.1")).toEqual(gives("0.51.1", "0.52.0"));
  });

  it("gives every other release a patch bump", () => {
    expect(refusal("0.51.1", [FIX, CHORE])).toBeUndefined();
    expect(refusal("0.52.0", [FIX, CHORE])).toEqual(gives("0.52.0", "0.51.1"));
  });

  it("reads a feat with no scope", () => {
    expect(
      refusal("0.52.0", [commit("f3f3f3f3", "feat: add it")]),
    ).toBeUndefined();
  });

  it("gives a feat a patch bump before 1.0 only when the config says so", () => {
    expect(refusal("0.51.1", [FEAT], true)).toBeUndefined();
    expect(refusal("1.3.0", [FEAT], true, "1.2.3")).toBeUndefined();
  });
});

describe("rule 10, a marker that changes the version", () => {
  it.each([
    "chore(api)!: drop a field (#3)",
    "chore: tidy (#3)\n\nfeat!: drop a field",
    "chore: tidy (#3)\n\nBREAKING CHANGE: a field is gone",
    "chore: tidy (#3)\n\nBREAKING-CHANGE: a field is gone",
    "chore: tidy (#3)\n\nRelease-As: 1.0.0",
    "chore: tidy (#3)\n\nrelease-as: 1.0.0",
  ])("refuses the commit message %j", (message) => {
    expect(refusal("0.52.0", [commit("e1e1e1e1", message), FEAT])).toEqual({
      rule: 10,
      reason: 'commit e1e1e1e has a "!", BREAKING CHANGE or Release-As marker',
    });
  });

  it("names the marker, not the bump that the marker would change", () => {
    const marked = commit("e1e1e1e1", "feat!: drop a field");

    expect(refusal("1.0.0", [marked])).toEqual({
      rule: 10,
      reason: 'commit e1e1e1e has a "!", BREAKING CHANGE or Release-As marker',
    });
  });

  it("keeps an exclamation mark in a description", () => {
    const loud = commit("e1e1e1e1", "chore: tidy it all! (#3)");

    expect(refusal("0.52.0", [loud, FEAT])).toBeUndefined();
  });
});
