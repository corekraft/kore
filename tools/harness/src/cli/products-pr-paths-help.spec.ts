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

  it("says the issue comes from a Refs, Closes or Fixes line, and names each reason a pull request is not audited", () => {
    expect(prPathsHelp.purpose).toContain("a Refs, Closes or Fixes line");
    expect(prPathsHelp.purpose).toContain("links no issue or several");
    expect(prPathsHelp.purpose).toContain("no owns");
  });

  it("names every reason a pull request is not audited, each as its own phrase in the purpose", () => {
    expect(prPathsHelp.purpose).toContain(
      "when its body links no issue or several",
    );
    expect(prPathsHelp.purpose).toContain(
      "its issue has no product label or several",
    );
    expect(prPathsHelp.purpose).toContain("the label is product-none");
    expect(prPathsHelp.purpose).toContain(
      "its product-<slug> label names no product in the products table",
    );
    expect(prPathsHelp.purpose).toContain(
      "its product has no owns to check against",
    );
  });

  it("names the refusals that exit 1: a missing --repo, and a file list of 100 or more files", () => {
    const refusal = prPathsHelp.exits.find((exit) => exit.code === 1);

    expect(refusal?.meaning).toContain("--repo");
    expect(refusal?.meaning).toContain("100 or more changed files");
  });

  it("names the operand's floor: a pull request number of 1 or more", () => {
    expect(prPathsHelp.operand).toContain("1 or more");
  });
});
