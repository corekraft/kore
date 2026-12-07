import { describe, expect, it } from "vitest";
import { scorecardHelp } from "./flow-scorecard-help.js";

describe("the flow scorecard help record", () => {
  it("describes exactly the dry-run flag, on one line", () => {
    expect(Object.keys(scorecardHelp.flags)).toEqual(["dry-run"]);
    expect(scorecardHelp.flags["dry-run"]).not.toContain("\n");
  });

  it("gives examples that each run the flow scorecard command", () => {
    for (const example of scorecardHelp.examples) {
      expect(example.command).toMatch(/^harness flow scorecard /);
    }
  });

  it("states each metric, the flag and the exits", () => {
    for (const part of [
      "Product outcomes closed",
      "Owner interrupts",
      "Factory share of work in flight",
      "loop-scorecard flag",
    ]) {
      expect(scorecardHelp.purpose).toContain(part);
    }
    expect(scorecardHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
    expect(scorecardHelp.effects.kind).toBe("mutates");
  });

  it("states the open owner items without a decision page, and their json key", () => {
    for (const part of [
      "Open owner items without a decision page",
      "decision:one-way-wait",
      "ready-for-human",
      "owner-pages",
      "none",
    ]) {
      expect(scorecardHelp.purpose).toContain(part);
    }
    expect(scorecardHelp.examples[1]?.shows).toContain("ownerItemsWithoutPage");
    expect(scorecardHelp.effects.detail).toContain("owner-pages");
    expect(scorecardHelp.exits[1]?.meaning).toContain("owner-pages");
  });
});
