import { describe, expect, it } from "vitest";
import { assess } from "./verdict.js";

describe("the judge refuses staged-release when it reads no diff and no release check", () => {
  it("reports a pattern mismatch that names staged-release, rather than matching every diff", () => {
    expect(assess("staged-release", {}, [])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining("staged-release"),
    });
  });
});
