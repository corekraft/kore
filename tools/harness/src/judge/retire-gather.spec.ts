import { describe, expect, it } from "vitest";
import { withRetirement } from "./retire-gather.js";

const PATTERN_MISMATCH = "deletes 1 file(s); that is a contract step";
const REFUSAL =
  "expand-contract, but the retirement of FLAG is refused: reason";

describe("withRetirement", () => {
  it("keeps the pattern mismatch and adds the retirement refusal after it", () => {
    expect(
      withRetirement(
        { patternMatches: false, patternMismatch: PATTERN_MISMATCH },
        { accepted: false, mismatch: REFUSAL },
      ),
    ).toEqual({
      patternMatches: false,
      patternMismatch: `${PATTERN_MISMATCH}; ${REFUSAL}`,
    });
  });

  it("states the retirement refusal alone when the verdict has no pattern mismatch", () => {
    expect(
      withRetirement(
        { patternMatches: false },
        { accepted: false, mismatch: REFUSAL },
      ),
    ).toEqual({ patternMatches: false, patternMismatch: REFUSAL });
  });

  it("leaves a verdict that already matches the pattern unchanged", () => {
    const verdict = { patternMatches: true };
    expect(
      withRetirement(verdict, { accepted: false, mismatch: REFUSAL }),
    ).toBe(verdict);
  });

  it("leaves the verdict unchanged when the retirement is accepted", () => {
    const verdict = {
      patternMatches: false,
      patternMismatch: PATTERN_MISMATCH,
    };
    expect(withRetirement(verdict, { accepted: true })).toBe(verdict);
  });
});
