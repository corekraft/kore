import { describe, expect, it } from "vitest";
import { ladderHelp } from "./flow-ladder-help.js";

describe("the flow ladder help record (#2179)", () => {
  it("describes exactly the flags the ladder declares, each on one line", () => {
    expect(Object.keys(ladderHelp.flags)).toEqual(["ledger", "chart-lock"]);
    for (const [name, text] of Object.entries(ladderHelp.flags)) {
      expect(text.trim(), name).not.toBe("");
      expect(text, name).not.toContain("\n");
    }
  });

  it("gives examples that each run the flow ladder command", () => {
    expect(ladderHelp.examples.length).toBeGreaterThan(0);
    for (const example of ladderHelp.examples) {
      expect(
        example.command.startsWith("harness flow ladder"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0 and 1, each once, with a meaning", () => {
    expect(ladderHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    for (const exit of ladderHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });

  it("is read-only, and says it writes nothing", () => {
    expect(ladderHelp.effects.kind).toBe("read-only");
    expect(ladderHelp.effects.detail).toContain("writes nothing");
  });

  it("says a superseded decision reverts a default only while decision-supersedes is on, and that the flag is off by default (#2777)", () => {
    expect(ladderHelp.purpose).toContain(
      "while decision-supersedes is on in the local overlay (off by default), when a decision.superseded naming its issue follows it",
    );
    expect(ladderHelp.purpose).toContain(
      "with the flag off, a superseding decision is not counted and the not-measured list says so;",
    );
  });

  it("says a reply to a default counts only from a known account while marker-known-authors is on, refuses a comment with no author or type then, and changes nothing with the flag off", () => {
    expect(ladderHelp.purpose).toContain(
      "With the local overlay's marker-known-authors flag on (off by default, [A marker counts only from a known account](https://github.com/corekraft/kore/blob/main/docs/domains/factory/decisions/0220-a-marker-counts-only-from-known-accounts.md)), a reply to a default comment counts only when its author is the ownerLogin in .claude/harness.json as a User, or a kore app account as a Bot; other comments are ignored, and the share refuses, with no share, when a comment carries no author or no type. With the flag off, every comment counts as before.",
    );
  });

  it("says decided comes from closed decision items or an accepted decided-by ADR, counted from the ADR's date", () => {
    expect(ladderHelp.purpose).toContain(
      "decided when its decision items are all closed, or an ADR it lists in decided-by is accepted, from the date the ADR gives",
    );
    expect(ladderHelp.purpose).not.toContain(
      "the accepted-ADR path to decided is not read yet",
    );
  });

  it("says the time to first live counts from the merge of #2130 with no target, and that a live capability stays counted", () => {
    expect(ladderHelp.purpose).toContain("ship-an-app");
    expect(ladderHelp.purpose).toContain(
      "from the merge of #2130 at 2026-11-29T00:17:34Z",
    );
    expect(ladderHelp.purpose).toContain("It sets no target");
    expect(ladderHelp.purpose).toContain("stays counted");
  });

  it("says what a fall books, that a second reopen of the same issue books no fall, and that every count states what it does not measure", () => {
    expect(ladderHelp.purpose).toContain(
      "A fall is booked for a revert on main of a listed item's pull request, and for a listed issue reopened after it closed",
    );
    expect(ladderHelp.purpose).toContain(
      "The ledger records one close per issue, so a second reopen of the same issue books no fall",
    );
    expect(ladderHelp.purpose).toContain(
      "Every count states what it does not measure",
    );
  });
});
