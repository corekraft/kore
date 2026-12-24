import { describe, expect, it } from "vitest";
import { constraintHelp } from "./flow-constraint-help.js";

describe("the flow constraint help record (#2166)", () => {
  it("describes exactly the flags the constraint declares, each on one line", () => {
    expect(Object.keys(constraintHelp.flags)).toEqual([
      "as-of",
      "since",
      "until",
      "ledger",
      "chart-lock",
    ]);
    for (const [name, text] of Object.entries(constraintHelp.flags)) {
      expect(text.trim(), name).not.toBe("");
      expect(text, name).not.toContain("\n");
    }
  });

  it("gives examples that each run the flow constraint command", () => {
    expect(constraintHelp.examples.length).toBeGreaterThan(0);
    for (const example of constraintHelp.examples) {
      expect(
        example.command.startsWith("harness flow constraint"),
        example.command,
      ).toBe(true);
      expect(example.shows.trim(), example.command).not.toBe("");
    }
  });

  it("names exit codes 0, 1 and 2, each once, with a meaning", () => {
    expect(constraintHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    for (const exit of constraintHelp.exits) {
      expect(exit.meaning.trim(), String(exit.code)).not.toBe("");
    }
  });

  it("names staged-release among the two-way-door patterns, as the wait counts it", () => {
    expect(constraintHelp.purpose).toContain(
      "no-behaviour-change, feature-flagged, dark-launched, expand-contract or staged-release",
    );
  });

  it("is read-only, and says it writes nothing", () => {
    expect(constraintHelp.effects.kind).toBe("read-only");
    expect(constraintHelp.effects.detail).toContain("writes nothing");
  });
});
