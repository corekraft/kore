import { describe, expect, it } from "vitest";
import { applyHelp } from "./products-help.js";

describe("the products apply help", () => {
  it("describes exactly the flags the command declares, each with a description", () => {
    expect(Object.keys(applyHelp.flags).sort()).toEqual([
      "dry-run",
      "override",
      "repo",
    ]);
    for (const description of Object.values(applyHelp.flags)) {
      expect(description.length).toBeGreaterThan(0);
    }
  });

  it("shows only declared flags in its examples, and says the command mutates", () => {
    for (const example of applyHelp.examples) {
      for (const flag of example.command.match(/--[a-z-]+/g) ?? []) {
        expect(Object.keys(applyHelp.flags)).toContain(flag.slice(2));
      }
    }
    expect(applyHelp.effects.kind).toBe("mutates");
  });
});
