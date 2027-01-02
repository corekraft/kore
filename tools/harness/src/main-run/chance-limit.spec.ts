import { describe, expect, it } from "vitest";
import { judgeChanceFailure } from "./chance-limit.js";

describe("the chance failure limit", () => {
  it("opens one ticket on the third chance failure of a day", () => {
    const openTicket = [0, 1, 2, 3].map(
      (chanceFailuresSoFar) =>
        judgeChanceFailure({
          verdict: "chance-failure",
          securityTest: false,
          chanceFailuresSoFar,
        }).openTicket,
    );

    expect(openTicket).toEqual([false, false, true, false]);
  });

  it("lets a chance failure of a test that is not a security test pass", () => {
    const outcome = judgeChanceFailure({
      verdict: "chance-failure",
      securityTest: false,
      chanceFailuresSoFar: 0,
    });

    expect(outcome).toEqual({
      blocks: false,
      chanceFailuresToday: 1,
      openTicket: false,
    });
  });
});

describe("the blocking rule", () => {
  it("keeps a security test blocking on every chance failure", () => {
    const blocks = [0, 1, 2, 3].map(
      (chanceFailuresSoFar) =>
        judgeChanceFailure({
          verdict: "chance-failure",
          securityTest: true,
          chanceFailuresSoFar,
        }).blocks,
    );

    expect(blocks).toEqual([true, true, true, true]);
  });

  it("blocks a test that fails both runs and counts no chance failure", () => {
    const outcome = judgeChanceFailure({
      verdict: "failed",
      securityTest: false,
      chanceFailuresSoFar: 1,
    });

    expect(outcome).toEqual({
      blocks: true,
      chanceFailuresToday: 1,
      openTicket: false,
    });
  });

  it("does not block a passing test and counts nothing", () => {
    const outcome = judgeChanceFailure({
      verdict: "passed",
      securityTest: true,
      chanceFailuresSoFar: 2,
    });

    expect(outcome).toEqual({
      blocks: false,
      chanceFailuresToday: 2,
      openTicket: false,
    });
  });

  it("refuses a count of chance failures that is not a whole number and says what to pass", () => {
    expect(() =>
      judgeChanceFailure({
        verdict: "chance-failure",
        securityTest: false,
        chanceFailuresSoFar: -1,
      }),
    ).toThrow(
      "chanceFailuresSoFar must be a whole number of 0 or more, got -1. Pass the chance failures already counted today, starting at 0.",
    );
  });
});
