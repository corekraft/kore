import { describe, expect, it } from "vitest";
import { triageRunHelp } from "./triage-help.js";

describe("the help of harness triage run", () => {
  it("says the flag gates it, that it writes to GitHub and what each exit means", () => {
    expect(triageRunHelp.purpose).toContain("loop-triage");
    expect(triageRunHelp.effects.kind).toBe("mutates");
    expect(triageRunHelp.exits.map((exit) => exit.code)).toEqual([0, 1]);
  });

  it("says a reader session skips an issue the routing above matched, under either matcher", () => {
    expect(triageRunHelp.purpose).toContain(
      "is neither held, rejected nor matched as above",
    );
    expect(triageRunHelp.purpose).not.toContain("in a reserved category");
  });

  it("says only the terminal that created a reader ends it", () => {
    expect(triageRunHelp.purpose).toContain(
      "only when the run is in the terminal that created it",
    );
  });

  it("names the reserved list with the charter matcher off, and the hard limits and secret paths with it on", () => {
    expect(triageRunHelp.purpose).toContain(
      "With decision-charter-matcher off in the local overlay, an issue whose title or body matches one of the decision matcher's reserved categories (ADR 0120) goes to ready-for-human; with it on, a hard limit (ADR 0215) or a secret path does.",
    );
  });
});
