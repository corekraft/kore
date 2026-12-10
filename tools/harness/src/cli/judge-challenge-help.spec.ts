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

  it("says a disagreement blocks only once the guardrail enforces", () => {
    expect(challengeHelp.flags["verdict"]).toBe(
      "agree or disagree; disagree fails the loop-challenge item, which keeps the PR unmerged only once judge-loop-challenge is in enforce.",
    );
  });

  it("gives examples that each run the judge challenge command", () => {
    for (const example of challengeHelp.examples) {
      expect(example.command).toMatch(/^harness judge challenge \d+ /);
    }
  });

  it("says a light-path result is only reported under checks and does not hold a merge", () => {
    expect(challengeHelp.purpose).toContain(
      "is only reported under checks and does not yet hold a merge",
    );
  });

  it("keeps the loop-self-change item for a harness-idea PR", () => {
    expect(challengeHelp.purpose).toContain(
      "While the loop-self-change flag is on in the local overlay, the judge's precheck passes the loop-challenge item only on an agreeing verdict",
    );
  });

  it("states the flag, the guardrail, the exits and the effect", () => {
    expect(challengeHelp.purpose).toContain("loop-self-change flag");
    expect(challengeHelp.purpose).toContain("judge-loop-challenge guardrail");
    expect(challengeHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    expect(challengeHelp.effects.kind).toBe("mutates");
  });
});
