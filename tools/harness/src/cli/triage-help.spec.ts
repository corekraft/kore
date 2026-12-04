import { describe, expect, it } from "vitest";
import { triageRunHelp } from "./triage-help.js";

describe("the help of harness triage run", () => {
  it("says the flag gates it, that it writes to GitHub and what each exit means", () => {
    expect(triageRunHelp.purpose).toContain("loop-triage");
    expect(triageRunHelp.effects.kind).toBe("mutates");
    expect(triageRunHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });

  it("calls the match a reserved category, which is wider than a hard limit", () => {
    expect(triageRunHelp.purpose).toContain("reserved categories (ADR 0120)");
    expect(triageRunHelp.purpose).not.toContain("hard limit");
  });
});
