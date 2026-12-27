import { describe, expect, it } from "vitest";
import { backfillHelp } from "./capability-backfill-help.js";

describe("the capability backfill help record", () => {
  it("describes exactly the one flag the command takes, and each description is one non-empty line", () => {
    expect(Object.keys(backfillHelp.flags)).toEqual(["entries"]);
    for (const [name, text] of Object.entries(backfillHelp.flags)) {
      expect(text.trim(), name).not.toBe("");
      expect(text, name).not.toContain("\n");
    }
  });

  it("gives examples that each run the capability backfill command, and says what each shows", () => {
    expect(backfillHelp.examples.length).toBeGreaterThan(0);
    for (const example of backfillHelp.examples) {
      expect(
        example.command.startsWith("harness capability backfill --entries "),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0 and 1, each once, with a meaning", () => {
    expect(backfillHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    for (const exit of backfillHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });

  it("says exit 1 covers a missing CAPABILITIES.md and a file with a problem, and that the reason goes to stderr", () => {
    const refusal = backfillHelp.exits.find((exit) => exit.code === 1);
    expect(refusal?.meaning).toContain("CAPABILITIES.md");
    expect(refusal?.meaning).toContain("stderr");
  });

  it("is read-only, and says it writes nothing", () => {
    expect(backfillHelp.effects.kind).toBe("read-only");
    expect(backfillHelp.effects.detail).toContain("writes nothing");
  });

  it("says in its purpose that each entry is read from the repository's files and that no other file is read", () => {
    expect(backfillHelp.purpose).toContain(
      "Each entry is read from the repository's files",
    );
    expect(backfillHelp.purpose).toContain("no other file is read");
  });

  it("points a reader who wants to write a status token to the capability status command", () => {
    expect(backfillHelp.whenNot).toContain("harness capability status");
    expect(backfillHelp.seeAlso).toContain("capability status");
  });
});
