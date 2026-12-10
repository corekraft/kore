import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { mergedIn } from "./merged-span.js";
import { mergedSessions } from "./merged-sessions.js";
import { inWindow, windowOf, type Span } from "./scope.js";

vi.mock("./github-waits.js");
vi.mock("./merged-span.js");
vi.mock("./scope.js");
vi.mock("./date-split.js", () => ({
  splitFiguresAt: (span: Span, at: Date, figures: (side: Span) => unknown) => ({
    at: at.toISOString(),
    before: figures([span[0], at.getTime()]),
    after: figures([at.getTime(), span[1]]),
  }),
}));

const SPLIT = { splitAt: new Date(50) };
const event = (ms: number, kind: Kind): LedgerEvent =>
  ({
    schema: 1,
    id: String(ms),
    source: "claude",
    kind,
    occurredAt: new Date(ms).toISOString(),
    recordedAt: new Date(ms).toISOString(),
  }) satisfies LedgerEvent;

beforeEach(() => {
  vi.mocked(time).mockImplementation((e) => Number(e.id));
  vi.mocked(windowOf).mockReturnValue([0, 100]);
  vi.mocked(inWindow).mockImplementation(([s, e], t) => t >= s && t < e);
  vi.mocked(mergedIn).mockImplementation(
    (events, span) =>
      events.filter((e) => e.kind === "pr.merged" && inWindow(span, time(e)))
        .length,
  );
});

describe("mergedSessions: sessions and agent-minutes per merged change on each side of the split", () => {
  it("counts the sessions and merged changes on each side, and divides by the merged changes", () => {
    const events = [
      event(10, "session.launch"),
      event(20, "session.launch"),
      event(60, "session.launch"),
      event(30, "pr.merged"),
      event(70, "pr.merged"),
      event(80, "pr.merged"),
    ];
    const activeSeconds = vi.fn((span: Span) => (span[1] === 50 ? 600 : 1200));

    expect(mergedSessions(events, SPLIT, activeSeconds)).toEqual({
      at: SPLIT.splitAt.toISOString(),
      before: {
        merged: 1,
        sessions: 2,
        agentMinutes: 10,
        sessionsPerMerged: 2,
        agentMinutesPerMerged: 10,
      },
      after: {
        merged: 2,
        sessions: 1,
        agentMinutes: 20,
        sessionsPerMerged: 0.5,
        agentMinutesPerMerged: 10,
      },
    });
  });

  it("gives no per-merged figure for a side with no merged change, and reads each side's seconds from its span", () => {
    const events = [event(10, "session.launch"), event(70, "pr.merged")];
    const activeSeconds = vi.fn(() => 300);

    const { before } = mergedSessions(events, SPLIT, activeSeconds);

    expect(before).toEqual({
      merged: 0,
      sessions: 1,
      agentMinutes: 5,
      sessionsPerMerged: null,
      agentMinutesPerMerged: null,
    });
    expect(activeSeconds).toHaveBeenCalledWith([0, 50]);
    expect(activeSeconds).toHaveBeenCalledWith([50, 100]);
  });
});
