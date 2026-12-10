import type { LedgerEvent } from "../ledger/index.js";
import { splitFiguresAt, type SplitFigures } from "./date-split.js";
import { time } from "./github-waits.js";
import { mergedIn } from "./merged-span.js";
import { inWindow, windowOf, type ScopeOptions, type Span } from "./scope.js";

export interface SessionFigure {
  merged: number;
  sessions: number;
  agentMinutes: number;
  sessionsPerMerged: number | null;
  agentMinutesPerMerged: number | null;
}

export type MergedSessions = SplitFigures<SessionFigure>;

const round = (value: number) => Math.round(value * 100) / 100;

function sessionsIn(events: LedgerEvent[], span: Span): number {
  return events.filter(
    (event) => event.kind === "session.launch" && inWindow(span, time(event)),
  ).length;
}

function figureIn(
  events: LedgerEvent[],
  span: Span,
  activeSecondsIn: (span: Span) => number,
): SessionFigure {
  const merged = mergedIn(events, span);
  const sessions = sessionsIn(events, span);
  const agentMinutes = activeSecondsIn(span) / 60;
  return {
    merged,
    sessions,
    agentMinutes: round(agentMinutes),
    sessionsPerMerged: merged === 0 ? null : round(sessions / merged),
    agentMinutesPerMerged: merged === 0 ? null : round(agentMinutes / merged),
  };
}

export function mergedSessions(
  events: LedgerEvent[],
  options: ScopeOptions & { splitAt: Date },
  activeSecondsIn: (span: Span) => number,
): MergedSessions {
  return splitFiguresAt(windowOf(options), options.splitAt, (side) =>
    figureIn(events, side, activeSecondsIn),
  );
}
