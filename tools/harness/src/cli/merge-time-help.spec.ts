import { describe, expect, it } from "vitest";
import { mergeTimeHelp, mergeTimeRequestsHelp } from "./merge-time-help.js";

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

describe("the merge-time requests help record", () => {
  it("says a merge with no logged call is not known, and a refused call is not counted", () => {
    expect(mergeTimeRequestsHelp.purpose).toContain("never as zero");
    expect(mergeTimeRequestsHelp.purpose).toContain(
      "A refused call is not counted",
    );
  });

  it("says it reads GitHub and the call log and changes nothing", () => {
    expect(mergeTimeRequestsHelp.effects.kind).toBe("read-only");
  });

  it("describes the log flag, and the limit and repo flags", () => {
    expect(Object.keys(mergeTimeRequestsHelp.flags)).toEqual([
      "limit",
      "repo",
      "log",
    ]);
    expect(mergeTimeRequestsHelp.flags["log"]).toContain("KORE_GH_CALL_LOG");
  });

  it("gives examples that each run harness merge-time requests, with the shown output", () => {
    expect(mergeTimeRequestsHelp.examples.length).toBeGreaterThan(0);
    for (const example of mergeTimeRequestsHelp.examples) {
      expect(
        example.command.startsWith("harness merge-time requests"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0, 1 and 2, each once", () => {
    expect(mergeTimeRequestsHelp.exits.map((exit) => exit.code)).toEqual([
      0, 1, 2,
    ]);
  });
});
