import { describe, expect, it } from "vitest";
import { mergeTimeHelp } from "./merge-time-help.js";

describe("the merge-time report help record", () => {
  it("says the push is the earliest check start on the last commit, and the merge is GitHub's merge time", () => {
    expect(mergeTimeHelp.purpose).toContain(
      "earliest start of a check run on the last commit",
    );
    expect(mergeTimeHelp.purpose).toContain("GitHub's merge time");
  });

  it("says it reads GitHub and changes nothing", () => {
    expect(mergeTimeHelp.effects.kind).toBe("read-only");
  });

  it("describes its two flags, limit and repo", () => {
    expect(Object.keys(mergeTimeHelp.flags)).toEqual(["limit", "repo"]);
    expect(mergeTimeHelp.flags["limit"]).toContain("from 1 to 100");
    expect(mergeTimeHelp.flags["repo"]).toContain("owner/name");
  });

  it("gives examples that each run harness merge-time report, with the shown output", () => {
    expect(mergeTimeHelp.examples.length).toBeGreaterThan(0);
    for (const example of mergeTimeHelp.examples) {
      expect(
        example.command.startsWith("harness merge-time report"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0, 1 and 2, each once, with a meaning", () => {
    expect(mergeTimeHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    for (const exit of mergeTimeHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });
});
