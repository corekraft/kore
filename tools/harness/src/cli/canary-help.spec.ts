import { describe, expect, it } from "vitest";
import { reportHelp } from "./canary-help.js";

describe("the canary report help record", () => {
  it("describes exactly the flags the report declares, each on one line", () => {
    expect(Object.keys(reportHelp.flags)).toEqual(["from", "to", "context"]);
    for (const [name, text] of Object.entries(reportHelp.flags)) {
      expect(text.trim(), name).not.toBe("");
      expect(text, name).not.toContain("\n");
    }
  });

  it("gives examples that each run the canary report command", () => {
    expect(reportHelp.examples.length).toBeGreaterThan(0);
    for (const example of reportHelp.examples) {
      expect(
        example.command.startsWith("harness canary report"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0, 1 and 2, each once, with a meaning", () => {
    expect(reportHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    for (const exit of reportHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });

  it("is read-only, and says it writes no file", () => {
    expect(reportHelp.effects.kind).toBe("read-only");
    expect(reportHelp.effects.detail).toContain("writes no file");
  });

  it("says in its purpose that it only reads and changes no log", () => {
    expect(reportHelp.purpose).toContain("It only reads");
    expect(reportHelp.purpose).toContain("changes no log");
  });

  it("names the required context flag and says the current context is never used", () => {
    expect(reportHelp.flags["context"]).toContain("Required");
    expect(reportHelp.flags["context"]).toContain(
      "the current context is never used",
    );
  });
});
