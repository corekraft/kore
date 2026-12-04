import { describe, expect, it } from "vitest";
import { briefFixture } from "./brief-support.js";
import { matchedText } from "./matched-text.js";

const BRIEF = briefFixture({ question: "Which one?", recommendation: "A" });
const BODY = [
  "### Question",
  "Which one?",
  "### Options",
  "A. Take the first.",
  "   It deletes the old data.",
  "### Evidence links",
  "#1",
].join("\n");

describe("matchedText", () => {
  it("is the question and recommendation alone with the charter matcher off", () => {
    expect(matchedText(BODY, BRIEF, false)).toBe("Which one?\nA");
  });

  it("adds every line of the Options section, and no later section, with it on", () => {
    expect(matchedText(BODY, BRIEF, true)).toBe(
      "Which one?\nA\nA. Take the first.\n   It deletes the old data.",
    );
  });
});
