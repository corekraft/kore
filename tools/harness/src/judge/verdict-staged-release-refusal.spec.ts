import { describe, expect, it } from "vitest";
import { assess } from "./verdict.js";

describe("the judge refuses a staged-release diff until its match rule lands", () => {
  it("reports a pattern mismatch for staged-release, rather than matching every diff", () => {
    expect(assess("staged-release", {}, [])).toMatchObject({
      patternMatches: false,
      patternMismatch: expect.stringContaining("staged-release"),
    });
  });
});
