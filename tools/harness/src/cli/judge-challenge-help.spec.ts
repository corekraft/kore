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

  it("says an agreeing verdict on an earlier head counts while verdict-carry is on, and a disagreement on a carried head holds", () => {
    expect(challengeHelp.purpose).toContain(
      "While the verdict-carry flag is on in the local overlay, an agreeing verdict on an earlier head counts for the head",
    );
    expect(challengeHelp.purpose).toContain(
      "a disagreement on any carried head holds the pull request",
    );
  });

  it("says a disagreement blocks only once the guardrail enforces", () => {
    expect(challengeHelp.flags["verdict"]).toBe(
      "agree or disagree; disagree fails the loop-challenge item, which keeps the PR unmerged only once judge-loop-challenge is in enforce. With light-path on, a disagree also keeps an activation or judge change not ready, whatever that guardrail's mode.",
    );
  });

  it("gives examples that each run the judge challenge command", () => {
    for (const example of challengeHelp.examples) {
      expect(example.command).toMatch(/^harness judge challenge \d+ /);
    }
  });

  it("says a light-path result holds the merge until it passes, and keeps the loop-self-change item", () => {
    expect(challengeHelp.purpose).toContain(
      "that result holds the pull request: it is not ready until the check passes",
    );
    expect(challengeHelp.purpose).toContain(
      "While the loop-self-change flag is on in the local overlay, the judge's precheck passes the loop-challenge item only on an agreeing verdict",
    );
  });

  it("says it posts while light-path or loop-self-change is on, and names an activation or judge change for light-path", () => {
    expect(challengeHelp.purpose).toContain(
      "an activation or a change under the judge while light-path is on",
    );
    expect(challengeHelp.purpose).toContain(
      "This command posts only while the loop-self-change flag or the light-path flag is on in the local overlay.",
    );
  });

  it("states the flag, the guardrail, the exits and the effect", () => {
    expect(challengeHelp.purpose).toContain("loop-self-change flag");
    expect(challengeHelp.purpose).toContain("judge-loop-challenge guardrail");
    expect(challengeHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
    expect(challengeHelp.effects.kind).toBe("mutates");
  });
});
