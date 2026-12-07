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

  it("keeps the options after a subheading inside the Options section", () => {
    const body = [
      "### Question",
      "Which one?",
      "### Options",
      "### Option A",
      "A. Take the first, which pays the invoice.",
      "### Option B",
      "B. Take the second.",
      "### Evidence links",
      "#1",
    ].join("\n");
    expect(matchedText(body, BRIEF, true)).toBe(
      "Which one?\nA\n### Option A\nA. Take the first, which pays the invoice.\n### Option B\nB. Take the second.",
    );
  });

  it("ends the Options section at a later brief heading after a subheading, and drops the sections after it", () => {
    const body = [
      "### Options",
      "### Option A",
      "A. Take the first.",
      "### Recommended default and its date, or none",
      "none",
      "### Unblocks",
      "#2",
    ].join("\n");
    expect(matchedText(body, BRIEF, true)).toBe(
      "Which one?\nA\n### Option A\nA. Take the first.",
    );
  });

  it("reads an Options section that is the last section of the body, with a subheading inside it", () => {
    const body = "### Options\n### Option A\nA. Pay the cloud bucket.";
    expect(matchedText(body, BRIEF, true)).toBe(
      "Which one?\nA\n### Option A\nA. Pay the cloud bucket.",
    );
  });
});
