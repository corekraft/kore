import { describe, expect, it } from "vitest";
import { challengeHelp } from "./judge-challenge-help.js";

describe("the judge challenge help record", () => {
  it("describes the verdict and reason flags, each on one line", () => {
    expect(Object.keys(challengeHelp.flags)).toEqual([
      "verdict",
      "reason",
      "reason-file",
    ]);
    for (const text of Object.values(challengeHelp.flags)) {
      expect(text).not.toContain("\n");
    }
  });

  it("gives examples that each run the judge challenge command", () => {
    for (const example of challengeHelp.examples) {
      expect(example.command).toMatch(/^harness judge challenge \d+ /);
    }
  });

  it("states the flag, the guardrail, the exits and the effect", () => {
    expect(challengeHelp.purpose).toContain("loop-self-change flag");
    expect(challengeHelp.purpose).toContain("judge-loop-challenge guardrail");
    expect(challengeHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    expect(challengeHelp.effects.kind).toBe("mutates");
  });
});
