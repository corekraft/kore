import { describe, expect, it } from "vitest";
import { prPathsHelp } from "./products-pr-paths-help.js";

describe("the products pr-paths help", () => {
  it("describes exactly the flag the command declares, with a description", () => {
    expect(Object.keys(prPathsHelp.flags)).toEqual(["repo"]);
    for (const description of Object.values(prPathsHelp.flags)) {
      expect(description.length).toBeGreaterThan(0);
    }
  });

  it("describes the pull request operand the command takes", () => {
    expect(prPathsHelp.operand).toMatch(/pull request number/);
  });

  it("shows only declared flags, and the global --json, in its examples, and says the command reads and changes nothing", () => {
    // --json is global to every command, so it is not declared in the command's own flags.
    const known = [...Object.keys(prPathsHelp.flags), "json"];
    for (const example of prPathsHelp.examples) {
      for (const flag of example.command.match(/--[a-z-]+/g) ?? []) {
        expect(known).toContain(flag.slice(2));
      }
    }
    expect(prPathsHelp.effects.kind).toBe("read-only");
  });

  it("names the exit codes: 0 for every audit run, and 1 only for a refusal", () => {
    expect(prPathsHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });
});
