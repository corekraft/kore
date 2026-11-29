import { describe, expect, it } from "vitest";
import { postHelp } from "./decision-post-help.js";

// The post help record is data. These tests pin what it must say: that the sender and the model come
// from the spawn environment and not the text, its operand, its exits, and that the ledger is append-only.

describe("the decision post help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(postHelp.purpose.trim()).not.toBe("");
    expect(postHelp.when.trim()).not.toBe("");
    expect(postHelp.whenNot.trim()).not.toBe("");
  });

  it("says the sender line and the model come from the spawn environment, never the text", () => {
    expect(postHelp.purpose).toContain("KORE_ROLE");
    expect(postHelp.purpose).toContain("KORE_AGENT");
    expect(postHelp.purpose).toContain("KORE_MODEL");
    expect(postHelp.purpose).toMatch(/never from the text/);
  });

  it("names its one operand, brief, and says any other is refused", () => {
    expect(postHelp.operand).toContain("brief");
    expect(postHelp.operand).toMatch(/refused/);
  });

  it("gives examples that start with harness decision post and say what they show", () => {
    expect(postHelp.examples.length).toBeGreaterThan(0);
    for (const example of postHelp.examples) {
      expect(example.command.startsWith("harness decision post ")).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("lists exit 0 and exit 2 for the operand, each code once, with a meaning", () => {
    const codes = postHelp.exits.map((exit) => exit.code);
    expect(codes).toContain(0);
    expect(codes).toContain(2);
    expect(new Set(codes).size).toBe(codes.length);
    for (const exit of postHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says it mutates GitHub and the ledger, and that the ledger is append-only", () => {
    expect(postHelp.effects.kind).toBe("mutates");
    expect(postHelp.effects.detail).toContain("shape:decision");
    expect(postHelp.effects.detail).toContain("append-only");
  });

  it("names related commands as decision commands", () => {
    for (const related of postHelp.seeAlso) {
      expect(related.startsWith("decision ")).toBe(true);
    }
  });
});
