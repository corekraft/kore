import { describe, expect, it, vi } from "vitest";
import * as goal from "./index.js";
import * as metrics from "./goal-metrics.js";
import * as scorecard from "./scorecard.js";

vi.mock("./goal-metrics.js", () => ({
  factoryShare: vi.fn(),
  goalNumbers: vi.fn(),
}));
vi.mock("./scorecard.js", () => ({
  renderScorecard: vi.fn(),
  scorecardOf: vi.fn(),
  shorterScorecard: vi.fn(),
  SCORECARD_BLOCK: "loop-scorecard",
  ScorecardError: class extends Error {},
}));
vi.mock("./scorecard-flag.js", () => ({
  loopScorecardOn: vi.fn(),
  LOOP_SCORECARD_FLAG: "loop-scorecard",
}));

describe("goal barrel", () => {
  it("publishes exactly these runtime names", () => {
    expect(Object.keys(goal).sort()).toEqual(
      [
        "LOOP_SCORECARD_FLAG",
        "SCORECARD_BLOCK",
        "ScorecardError",
        "factoryShare",
        "goalNumbers",
        "inert",
        "loopScorecardOn",
        "renderScorecard",
        "scorecardOf",
        "shorterScorecard",
      ].sort(),
    );
  });

  it("re-exports the one function goal-check reads, unchanged", () => {
    expect(goal.goalNumbers).toBe(metrics.goalNumbers);
    expect(goal.scorecardOf).toBe(scorecard.scorecardOf);
  });
});
