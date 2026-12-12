import { describe, expect, it } from "vitest";
import { mainRedHelp } from "./main-red-help.js";

describe("the main-red status help record", () => {
  it("says a later green push run clears nothing, and names the three clears", () => {
    expect(mainRedHelp.purpose).toContain(
      "A later green push run clears nothing",
    );
    expect(mainRedHelp.purpose).toContain("a rerun that passed");
    expect(mainRedHelp.purpose).toContain(
      "a merged pull request whose body has a Repairs line",
    );
    expect(mainRedHelp.purpose).toContain(
      "a full run dispatched on main, at or after the failed commit, that passed",
    );
  });

  it("says a first attempt that is still running is not red", () => {
    expect(mainRedHelp.purpose).toContain(
      "A first attempt that is still running is not red",
    );
  });

  it("says it reads the push runs through gh and prints each red run", () => {
    expect(mainRedHelp.purpose).toContain("push run of check.yml on main");
    expect(mainRedHelp.purpose).toContain(
      "prints each red run with its commit, its link, its id and the fixes",
    );
  });

  it("states its purpose, when and whenNot as text", () => {
    expect(mainRedHelp.purpose.trim()).not.toBe("");
    expect(mainRedHelp.when.trim()).not.toBe("");
    expect(mainRedHelp.whenNot.trim()).not.toBe("");
  });

  it("describes its one flag, --repo, as the repository whose main is read", () => {
    expect(Object.keys(mainRedHelp.flags)).toEqual(["repo"]);
    expect(mainRedHelp.flags["repo"]).toContain("owner/name");
    expect(mainRedHelp.flags["repo"]).toContain("origin repository");
  });

  it("gives examples that each run harness main-red status, with the shown output", () => {
    expect(mainRedHelp.examples.length).toBeGreaterThan(0);
    for (const example of mainRedHelp.examples) {
      expect(
        example.command.startsWith("harness main-red status"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0 and 1, each once, with a meaning", () => {
    expect(mainRedHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    for (const exit of mainRedHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });

  it("is read-only, and says it writes nothing", () => {
    expect(mainRedHelp.effects.kind).toBe("read-only");
    expect(mainRedHelp.effects.detail).toContain("writes nothing");
  });

  it("points to judge merge, a command the registry finds, as its related command", () => {
    expect(mainRedHelp.seeAlso).toEqual(["judge merge"]);
  });
});
