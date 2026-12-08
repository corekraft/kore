import { describe, expect, it } from "vitest";
import { REPLAY_WINDOW, replayVerdict } from "./none-replay-verdict.js";

const PASSING = {
  scanned: REPLAY_WINDOW,
  matches: [1, 2, 3],
  labels: { 1: "fix" as const, 2: "fix" as const, 3: "fix" as const },
  reverted: [],
};

describe("replayVerdict: a pass needs the window, three fixes and no revert", () => {
  it("passes when the window was read, three matches are fixes, and none was undone", () => {
    expect(replayVerdict(PASSING)).toEqual({ result: "pass", reasons: [] });
  });

  it("widens when the window was not read in full", () => {
    expect(
      replayVerdict({ ...PASSING, scanned: REPLAY_WINDOW - 1 }).result,
    ).toBe("widen");
  });

  it("fails when a match adds new behaviour", () => {
    expect(
      replayVerdict({
        ...PASSING,
        labels: { 1: "fix", 2: "new-behaviour", 3: "fix" },
      }).result,
    ).toBe("fail");
  });

  it("fails when a match was undone by a revert", () => {
    expect(replayVerdict({ ...PASSING, reverted: [2] })).toEqual({
      result: "fail",
      reasons: ["pull request 2 was undone by a revert"],
    });
  });

  it("fails when a match has no challenger label", () => {
    expect(
      replayVerdict({ ...PASSING, labels: { 1: "fix", 2: "fix" } }).result,
    ).toBe("fail");
  });
});
