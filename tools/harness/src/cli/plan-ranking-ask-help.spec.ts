import { describe, expect, it } from "vitest";
import { rankingAskHelp } from "./plan-ranking-ask-help.js";

// The ranking ask's help record is data. These tests pin what it must say: that the ask never
// defaults on silence, that its examples start with the command, that each flag is described
// on one line, and that its exits and effects name what happens (ADR 0098).

describe("the plan ranking-ask help record", () => {
  it("states that the ask never defaults on silence and that bd priority applies until answered", () => {
    const text = `${rankingAskHelp.purpose} ${rankingAskHelp.when}`;

    expect(text).toMatch(/never defaults on silence/);
    expect(text).toMatch(/bd priority/);
  });

  it("states its purpose, when and whenNot as text", () => {
    expect(rankingAskHelp.purpose.trim()).not.toBe("");
    expect(rankingAskHelp.when.trim()).not.toBe("");
    expect(rankingAskHelp.whenNot.trim()).not.toBe("");
  });

  it("gives examples that start with harness plan ranking-ask and say what they show", () => {
    expect(rankingAskHelp.examples.length).toBeGreaterThan(0);
    for (const example of rankingAskHelp.examples) {
      expect(example.command.startsWith("harness plan ranking-ask ")).toBe(
        true,
      );
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("describes every flag in one line", () => {
    for (const text of Object.values(rankingAskHelp.flags)) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/[\r\n]/);
    }
  });

  it("gives exit 0 and exit 1 each once, with a meaning", () => {
    const codes = rankingAskHelp.exits.map((exit) => exit.code);

    expect(codes).toEqual([0, 1]);
    for (const exit of rankingAskHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says the command mutates GitHub and writes no file", () => {
    expect(rankingAskHelp.effects.kind).toBe("mutates");
    expect(rankingAskHelp.effects.detail).toMatch(/writes no file/);
  });
});
