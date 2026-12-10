import { describe, expect, it } from "vitest";
import type { MergedSessions, SessionFigure } from "../flow/index.js";
import { mergedSessionLines } from "./flow-lines.js";

const AT = "2026-01-01T00:00:00.000Z";

const figure = (overrides: Partial<SessionFigure>): SessionFigure => ({
  merged: 0,
  sessions: 0,
  agentMinutes: 0,
  sessionsPerMerged: null,
  agentMinutesPerMerged: null,
  ...overrides,
});

describe("mergedSessionLines: sessions and agent-minutes per merged change, before and after the split", () => {
  it("prints the sessions and the agent-minutes per merged change on each side, each with its total and merged count", () => {
    const figures: MergedSessions = {
      at: AT,
      before: figure({
        merged: 2,
        sessions: 4,
        agentMinutes: 10,
        sessionsPerMerged: 2,
        agentMinutesPerMerged: 5,
      }),
      after: figure({
        merged: 1,
        sessions: 3,
        agentMinutes: 20,
        sessionsPerMerged: 3,
        agentMinutesPerMerged: 20,
      }),
    };

    expect(mergedSessionLines(figures)).toEqual([
      `Sessions per merged change, split at ${AT}: before 2 (4 sessions over 2 merged changes), after 3 (3 sessions over 1 merged change)`,
      `Agent-minutes per merged change, split at ${AT}: before 5 (10 minutes over 2 merged changes), after 20 (20 minutes over 1 merged change)`,
    ]);
  });

  it("prints no merged change for a side that has none, and keeps the other side's figures", () => {
    const figures: MergedSessions = {
      at: AT,
      before: figure({ sessions: 1, agentMinutes: 5 }),
      after: figure({
        merged: 1,
        sessions: 1,
        agentMinutes: 5,
        sessionsPerMerged: 1,
        agentMinutesPerMerged: 5,
      }),
    };

    const [sessions, minutes] = mergedSessionLines(figures);

    expect(sessions).toBe(
      `Sessions per merged change, split at ${AT}: before no merged change, after 1 (1 session over 1 merged change)`,
    );
    expect(minutes).toBe(
      `Agent-minutes per merged change, split at ${AT}: before no merged change, after 5 (5 minutes over 1 merged change)`,
    );
  });
});
