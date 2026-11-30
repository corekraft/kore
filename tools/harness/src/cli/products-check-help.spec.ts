import { describe, expect, it } from "vitest";
import { checkHelp } from "./products-check-help.js";

describe("the products check help", () => {
  it("describes exactly the flags the command declares, each with a description", () => {
    expect(Object.keys(checkHelp.flags)).toEqual(["repo"]);
    for (const description of Object.values(checkHelp.flags)) {
      expect(description.length).toBeGreaterThan(0);
    }
  });

  it("shows only declared flags in its examples, and says the command is read-only", () => {
    for (const example of checkHelp.examples) {
      for (const flag of example.command.match(/--[a-z-]+/g) ?? []) {
        // --json is the global output flag, every command accepts it.
        expect([...Object.keys(checkHelp.flags), "json"]).toContain(
          flag.slice(2),
        );
      }
    }
    expect(checkHelp.effects.kind).toBe("read-only");
  });

  it("says audit mode exits 0 on findings, and names exit 1 for a refusal", () => {
    expect(checkHelp.exits.find((exit) => exit.code === 0)?.meaning).toMatch(
      /do not fail/,
    );
    expect(checkHelp.exits.find((exit) => exit.code === 1)).toBeDefined();
  });
});
