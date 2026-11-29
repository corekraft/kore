import { describe, expect, it } from "vitest";
import { rankingRecordHelp } from "./plan-ranking-record-help.js";

// The ranking record's help record is data. These tests pin what it must say: that the file is written only from the
// owner's untagged reply, that its examples start with the command, that each flag is one line, and that its exits and
// effects name what happens (ADR 0098).

describe("the plan ranking-record help record", () => {
  it("states that the file is written only from the owner's untagged reply, and that silence writes nothing", () => {
    const text = `${rankingRecordHelp.purpose} ${rankingRecordHelp.whenNot}`;

    expect(text).toMatch(/untagged/);
    expect(text).toMatch(
      /silence, a tagged reply or an agent's reply writes nothing/,
    );
  });

  it("gives examples that start with harness plan ranking-record and say what they show", () => {
    expect(rankingRecordHelp.examples.length).toBeGreaterThan(0);
    for (const example of rankingRecordHelp.examples) {
      expect(example.command.startsWith("harness plan ranking-record ")).toBe(
        true,
      );
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("describes every flag in one line", () => {
    for (const text of Object.values(rankingRecordHelp.flags)) {
      expect(text.trim()).not.toBe("");
      expect(text).not.toMatch(/[\r\n]/);
    }
  });

  it("names the duplicate ranking items case in exit 1", () => {
    const exit1 = rankingRecordHelp.exits.find((exit) => exit.code === 1);

    expect(exit1?.meaning).toMatch(/more than one ranking item/);
  });

  it("gives exit 0 and exit 1 each once, with a meaning", () => {
    const codes = rankingRecordHelp.exits.map((exit) => exit.code);

    expect(codes).toEqual([0, 1]);
    for (const exit of rankingRecordHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says the --ranking file is left unchanged and the ranking goes to the ranking path", () => {
    const flag = rankingRecordHelp.flags.ranking;

    expect(flag).toMatch(/writes docs\/domains\/ranking\.yaml/);
    expect(flag).toMatch(/leaves this file unchanged/);
    expect(flag).not.toMatch(/rewritten/);
  });

  it("says the command writes the ranking file, posts at most one signed refusal, and records no ledger event", () => {
    expect(rankingRecordHelp.effects.kind).toBe("mutates");
    expect(rankingRecordHelp.effects.detail).toMatch(
      /writes docs\/domains\/ranking\.yaml/,
    );
    expect(rankingRecordHelp.effects.detail).toMatch(
      /one signed refusal comment on the ranking item/,
    );
    expect(rankingRecordHelp.effects.detail).toMatch(/no ledger event/);
  });

  it("names the next step after a write: commit the file in a worktree and open it with harness pr open", () => {
    const text = `${rankingRecordHelp.purpose} ${rankingRecordHelp.effects.detail}`;

    expect(text).toMatch(
      /commit docs\/domains\/ranking\.yaml in a worktree and open it with harness pr open/,
    );
  });
});
