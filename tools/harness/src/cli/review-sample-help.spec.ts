import { describe, expect, it } from "vitest";
import { sampleHelp } from "./review-sample-help.js";

describe("the review sample help record", () => {
  it("describes exactly the dry-run flag, on one line", () => {
    expect(Object.keys(sampleHelp.flags)).toEqual(["dry-run"]);
    const text = sampleHelp.flags["dry-run"] ?? "";
    expect(text.trim()).not.toBe("");
    expect(text).not.toContain("\n");
  });

  it("gives examples that each run the review sample command", () => {
    expect(sampleHelp.examples.length).toBeGreaterThan(0);
    for (const example of sampleHelp.examples) {
      expect(
        example.command.startsWith("harness review sample"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0, 1 and 2, each once, with a meaning", () => {
    expect(sampleHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    for (const exit of sampleHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });

  it("exits 1 when the limit passes and a step it cannot take yet is missing, and the error names the fix", () => {
    const refusal = sampleHelp.exits.find((exit) => exit.code === 1);
    expect(refusal?.meaning).toContain("the limit passed");
    expect(refusal?.meaning).toContain("the error names the fix");
  });

  it("states the sample rule: at least 60 picked merges, more than 3 percent of them breaking a rule", () => {
    expect(sampleHelp.purpose).toContain("at least 60 picked merges");
    expect(sampleHelp.purpose).toContain("more than 3 percent");
  });

  it("says the verdict of each review blocks nothing", () => {
    expect(sampleHelp.purpose).toContain("the verdict blocks nothing");
  });

  it("says the dry run writes nothing", () => {
    const dryRun = sampleHelp.flags["dry-run"] ?? "";
    expect(dryRun).toContain("write nothing");
    expect(sampleHelp.effects.detail).toContain("a dry run writes nothing");
  });

  it("is a mutating command, and its effects name the review and ledger writes", () => {
    expect(sampleHelp.effects.kind).toBe("mutates");
    expect(sampleHelp.effects.detail).toContain("review.run event");
  });

  it("points a pull request before it merges to review run instead", () => {
    expect(sampleHelp.whenNot).toContain("review run");
  });
});
