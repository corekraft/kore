import { describe, expect, it } from "vitest";
import { postReadingHelp } from "./decision-post-reading-help.js";

// The post-reading help record is data. These tests pin what it must say: the sender and model come from the
// spawn environment, the reading is posted as a comment and writes nothing else, and its flag, examples and exits.

describe("the decision post-reading help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(postReadingHelp.purpose.trim()).not.toBe("");
    expect(postReadingHelp.when.trim()).not.toBe("");
    expect(postReadingHelp.whenNot.trim()).not.toBe("");
  });

  it("says the sender line and the model come from the spawn environment, never the text", () => {
    expect(postReadingHelp.purpose).toContain("KORE_ROLE");
    expect(postReadingHelp.purpose).toContain("KORE_AGENT");
    expect(postReadingHelp.purpose).toContain("KORE_MODEL");
    expect(postReadingHelp.purpose).toMatch(/never from the text/);
  });

  it("says the reading is one comment on the issue and that it records no ledger event", () => {
    expect(postReadingHelp.purpose).toContain(
      "posted as one sender-lined comment on the issue named by --issue",
    );
    expect(postReadingHelp.effects.detail).toMatch(/no ledger event/);
  });

  it("names its one flag, --issue, as the issue number the reading goes on", () => {
    expect(Object.keys(postReadingHelp.flags)).toEqual(["issue"]);
    expect(postReadingHelp.flags["issue"]).toMatch(/issue number/);
  });

  it("gives examples that start with harness decision post-reading and say what they show", () => {
    expect(postReadingHelp.examples.length).toBeGreaterThan(0);
    for (const example of postReadingHelp.examples) {
      expect(example.command.startsWith("harness decision post-reading ")).toBe(
        true,
      );
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("lists exits 0, 1 and 2, each code once, with a meaning", () => {
    const codes = postReadingHelp.exits.map((exit) => exit.code);
    expect(codes).toEqual([0, 1, 2]);
    for (const exit of postReadingHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("names the decision post command it sits beside as related", () => {
    expect(postReadingHelp.seeAlso).toContain("decision post");
  });
});
