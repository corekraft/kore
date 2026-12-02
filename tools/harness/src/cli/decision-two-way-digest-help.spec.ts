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

  it("says every merge without the owner's approval gets one status read, whether or not it has a link", () => {
    expect(twoWayDigestHelp.purpose).toContain(
      "Each merge the owner did not approve has one read-only status read on its merged head, whether or not it has a link.",
    );
    expect(twoWayDigestHelp.purpose).not.toContain(
      "A merge with no link has one status read",
    );
  });

  it("says the evidence link needs an Evidence section in the body and a successful status on the merged head", () => {
    expect(twoWayDigestHelp.purpose).toContain(
      "when its body has an Evidence section and its kore/evidence status on the merged head succeeded, else none recorded",
    );
  });

  it("says a missing evidence link is left out of the --json object, with evidenceReason saying why, and never printed as undefined", () => {
    const json = twoWayDigestHelp.examples.find((example) =>
      example.command.endsWith("--json"),
    );
    expect(json?.shows).toContain(
      "when there is no link the evidence key is left out and evidenceReason says why",
    );
    expect(json?.shows).not.toContain("undefined");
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
