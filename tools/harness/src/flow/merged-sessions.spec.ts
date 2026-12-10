import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Kind, LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { mergedIn } from "./merged-span.js";
import { mergedSessions } from "./merged-sessions.js";
import { inWindow, windowOf } from "./scope.js";
import type { Span } from "./scope.js";

vi.mock("./github-waits.js");
vi.mock("./merged-span.js");
vi.mock("./scope.js");
vi.mock("./date-split.js", () => ({
  splitFiguresAt: vi.fn(
    (
      span: Span,
      at: Date,
      figures: (side: Span) => unknown,
    ): { at: string; before: unknown; after: unknown } => ({
      at: at.toISOString(),
      before: figures([span[0], at.getTime()]),
      after: figures([at.getTime(), span[1]]),
    }),
  ),
}));

const WINDOW: Span = [0, 100];
const SPLIT = new Date(50);

function event(ms: number, kind: Kind): LedgerEvent {
  return {
    schema: 1,
    id: String(ms),
    source: "claude",
    kind,
    occurredAt: new Date(ms).toISOString(),
    recordedAt: new Date(ms).toISOString(),
  } satisfies LedgerEvent;
}

beforeEach(() => {
  vi.mocked(time).mockImplementation((e) => Number(e.id));
  vi.mocked(inWindow).mockImplementation(
    ([start, end], t) => t >= start && t < end,
  );
  vi.mocked(windowOf).mockReturnValue(WINDOW);
  vi.mocked(mergedIn).mockImplementation(
    (events, span) =>
      events.filter((e) => e.kind === "pr.merged" && inWindow(span, time(e)))
        .length,
  );
});

describe("mergedSessions: sessions and agent-minutes per merged change, before and after the split", () => {
  it("counts the sessions launched and the merged changes on each side, and divides them", () => {
    const events = [
      event(10, "session.launch"),
      event(20, "session.launch"),
      event(60, "session.launch"),
      event(30, "pr.merged"),
      event(70, "pr.merged"),
      event(80, "pr.merged"),
    ];
    const activeSeconds = vi.fn((span: Span) => (span[1] === 50 ? 600 : 1200));

    expect(mergedSessions(events, { splitAt: SPLIT }, activeSeconds)).toEqual({
      at: SPLIT.toISOString(),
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

  it("gives no per-merged figure for a side with no merged change, and still counts its sessions and minutes", () => {
    const events = [event(10, "session.launch"), event(70, "pr.merged")];
    const activeSeconds = vi.fn(() => 300);

    const figures = mergedSessions(events, { splitAt: SPLIT }, activeSeconds);

    expect(figures.before).toEqual({
      merged: 0,
      sessions: 1,
      agentMinutes: 5,
      sessionsPerMerged: null,
      agentMinutesPerMerged: null,
    });
    expect(figures.after.merged).toBe(1);
    expect(figures.after.sessionsPerMerged).toBe(0);
  });

  it("reads the agent seconds of each side from that side's span only", () => {
    const activeSeconds = vi.fn(() => 0);

    mergedSessions([], { splitAt: SPLIT }, activeSeconds);

    expect(activeSeconds).toHaveBeenCalledWith([0, 50]);
    expect(activeSeconds).toHaveBeenCalledWith([50, 100]);
    expect(activeSeconds).toHaveBeenCalledTimes(2);
  });

  it("rounds each per-merged figure to two decimals", () => {
    const events = [
      event(10, "session.launch"),
      event(20, "session.launch"),
      event(30, "pr.merged"),
      event(40, "pr.merged"),
      event(45, "pr.merged"),
    ];
    const activeSeconds = vi.fn(() => 100);

    const { before } = mergedSessions(
      events,
      { splitAt: SPLIT },
      activeSeconds,
    );

    expect(before.sessionsPerMerged).toBe(0.67);
    expect(before.agentMinutesPerMerged).toBe(0.56);
  });
});
