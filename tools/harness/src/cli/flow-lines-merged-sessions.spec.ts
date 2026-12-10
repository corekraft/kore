import { describe, expect, it, vi } from "vitest";
import type { MergedSessions } from "../flow/index.js";
import {
  mergedSessionLines,
  mergedSessionReportLines,
} from "./flow-lines-merged-sessions.js";

vi.mock("./flow-lines-writer-cost.js", () => ({
  changes: (n: number) => `${n} stubbed change(s)`,
}));

const AT = "2026-01-01T00:00:00.000Z";

describe("mergedSessionLines: sessions and agent-minutes per merged change, before and after the split", () => {
  it("prints each figure with its total and merged count, and says no merged change for a side with none", () => {
    const figures: MergedSessions = {
      at: AT,
      before: {
        merged: 2,
        sessions: 4,
        agentMinutes: 10,
        sessionsPerMerged: 2,
        agentMinutesPerMerged: 5,
      },
      after: {
        merged: 0,
        sessions: 1,
        agentMinutes: 5,
        sessionsPerMerged: null,
        agentMinutesPerMerged: null,
      },
    };

    expect(mergedSessionLines(figures)).toEqual([
      `Sessions per merged change, split at ${AT}: before 2 (4 sessions over 2 stubbed change(s)), after no merged change`,
      `Agent-minutes per merged change, split at ${AT}: before 5 (10 minutes over 2 stubbed change(s)), after no merged change`,
    ]);
  });
});

describe("mergedSessionReportLines: the lines only when the report has the split", () => {
  it("prints no line when the report has no sessions split", () => {
    expect(mergedSessionReportLines({})).toEqual([]);
  });

  it("prints the split's two lines when the report has one", () => {
    const figures: MergedSessions = {
      at: AT,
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

    expect(mergedSessionReportLines({ mergedSessionsSplit: figures })).toEqual(
      mergedSessionLines(figures),
    );
  });
});
