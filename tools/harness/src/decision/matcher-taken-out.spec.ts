import { describe, expect, it } from "vitest";
import { matchedByParts } from "./matcher.js";

describe("the charter match with the taken-out phrases, read by the real hard limits", () => {
  it("takes a listed phrase out of the recommendation when the question ends with a question mark and has no phrase", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it while hold all stands"],
        },
        true,
      ),
    ).toBeUndefined();
  });

  it("keeps a listed phrase in the recommendation when the recommendation ends with a question mark, and names charter", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it while hold all stands?"],
        },
        true,
      ),
    ).toBe("charter");
  });

  it("keeps a listed phrase in one option when that option ends with a question mark, and names charter", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it", "B. Keep it while hold all stands?"],
        },
        true,
      ),
    ).toBe("charter");
  });

  it("takes a listed phrase out of the recommendation when one option ends with a question mark", () => {
    expect(
      matchedByParts(
        {
          question: "Which store?",
          other: ["Keep it while hold all stands", "B. Leave it?"],
        },
        true,
      ),
    ).toBeUndefined();
  });
});
