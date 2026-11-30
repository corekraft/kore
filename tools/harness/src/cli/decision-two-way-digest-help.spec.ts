import { describe, expect, it } from "vitest";
import { twoWayDigestHelp } from "./decision-two-way-digest-help.js";

// The two-way digest help record is data. These tests pin what it must say: that the command is
// read-only, that --since is required and a real day, its exits, and that its examples name the command.

describe("the decision two-way-digest help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(twoWayDigestHelp.purpose.trim()).not.toBe("");
    expect(twoWayDigestHelp.when.trim()).not.toBe("");
    expect(twoWayDigestHelp.whenNot.trim()).not.toBe("");
  });

  it("says the command is read-only and writes nothing", () => {
    expect(twoWayDigestHelp.purpose).toMatch(/Read-only/);
    expect(twoWayDigestHelp.effects.kind).toBe("read-only");
  });

  it("describes its --since flag as required and a real YYYY-MM-DD day", () => {
    expect(twoWayDigestHelp.flags["since"]).toMatch(/YYYY-MM-DD/);
    expect(twoWayDigestHelp.flags["since"]).toMatch(/Required/);
  });

  it("gives examples that start with harness decision two-way-digest and say what they show", () => {
    expect(twoWayDigestHelp.examples.length).toBeGreaterThan(0);
    for (const example of twoWayDigestHelp.examples) {
      expect(
        example.command.startsWith("harness decision two-way-digest "),
      ).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("lists exits 0, 1 and 2, each code once, with a meaning", () => {
    const codes = twoWayDigestHelp.exits.map((exit) => exit.code);
    expect(codes).toEqual([0, 1, 2]);
    for (const exit of twoWayDigestHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says exit 1 also refuses a commit listing that reaches its bound, and names --since", () => {
    const refused = twoWayDigestHelp.exits.find((exit) => exit.code === 1);
    expect(refused?.meaning).toMatch(/commits on main/);
    expect(refused?.meaning).toMatch(/pass a later --since/);
  });
});
