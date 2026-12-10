import { describe, expect, it, vi } from "vitest";
import type { MergedSessions } from "../flow/index.js";
import { mergedSessionLines } from "./flow-lines-merged-sessions.js";
import { mergedSessionReportLines } from "./flow-lines-merged-sessions-report.js";

vi.mock("./flow-lines-merged-sessions.js");

const figures: MergedSessions = {
  at: "2026-01-01T00:00:00.000Z",
  before: {
    merged: 1,
    sessions: 3,
    agentMinutes: 9,
    sessionsPerMerged: 3,
    agentMinutesPerMerged: 9,
  },
  after: {
    merged: 1,
    sessions: 1,
    agentMinutes: 3,
    sessionsPerMerged: 1,
    agentMinutesPerMerged: 3,
  },
};

describe("mergedSessionReportLines: the lines only when the report has the split", () => {
  it("prints no line, and formats nothing, when the report has no sessions split", () => {
    expect(mergedSessionReportLines({})).toEqual([]);
    expect(mergedSessionLines).not.toHaveBeenCalled();
  });

  it("prints the lines the formatter gives for the split when the report has one", () => {
    vi.mocked(mergedSessionLines).mockReturnValue(["SESSIONS-LINE"]);

    expect(mergedSessionReportLines({ mergedSessionsSplit: figures })).toEqual([
      "SESSIONS-LINE",
    ]);
    expect(mergedSessionLines).toHaveBeenCalledWith(figures);
  });
});
