import {
  hasOpenBackground,
  hasOpenQuestion,
  type LedgerEvent,
} from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const SILENCE_SECONDS = 900;

export interface StalledPanes {
  silenceSeconds: number;
  recorded: number;
  silentSessions: number;
  backgroundExcluded: number;
  questionExcluded: number;
}

function lastTokensBySession(
  events: readonly LedgerEvent[],
  window: Span,
  silentAt: number,
): Map<string, LedgerEvent> {
  const last = new Map<string, LedgerEvent>();
  for (const event of events) {
    const at = time(event);
    if (
      event.kind !== "token.usage" ||
      event.session === undefined ||
      !inWindow(window, at) ||
      at > silentAt
    ) {
      continue;
    }
    const seen = last.get(event.session);
    if (seen === undefined || at >= time(seen)) {
      last.set(event.session, event);
    }
  }
  return last;
}

interface Grouped {
  results: Map<string, LedgerEvent[]>;
  byPane: Map<string, LedgerEvent[]>;
  replies: LedgerEvent[];
}

function groupEvents(events: readonly LedgerEvent[]): Grouped {
  const grouped: Grouped = {
    results: new Map(),
    byPane: new Map(),
    replies: [],
  };
  for (const e of events) {
    if (e.kind === "session.result" && e.session !== undefined) {
      addTo(grouped.results, e.session, e);
    }
    if (e.pane !== undefined) {
      addTo(grouped.byPane, e.pane, e);
    }
    if (e.kind === "owner.replied") {
      grouped.replies.push(e);
    }
  }
  return grouped;
}

function addTo(
  groups: Map<string, LedgerEvent[]>,
  key: string,
  event: LedgerEvent,
): void {
  const group = groups.get(key);
  if (group === undefined) {
    groups.set(key, [event]);
  } else {
    group.push(event);
  }
}

function answeredSince(
  results: readonly LedgerEvent[],
  paneEvents: readonly LedgerEvent[],
  since: number,
  silentAt: number,
): boolean {
  const within = (e: LedgerEvent): boolean => {
    const at = time(e);
    return at > since && at <= silentAt;
  };
  return (
    results.some(within) ||
    paneEvents.some((e) => e.kind === "pane.finished" && within(e))
  );
}

export function stalledPanes(
  events: readonly LedgerEvent[],
  window: Span,
  asOf: number,
): StalledPanes {
  const silentAt = Math.min(window[1], asOf);
  const recorded = events.filter(
    (e) => e.kind === "pane.stalled" && inWindow(window, time(e)),
  ).length;
  let silentSessions = 0;
  let backgroundExcluded = 0;
  let questionExcluded = 0;
  const grouped = groupEvents(events);
  for (const [session, tokens] of lastTokensBySession(
    events,
    window,
    silentAt,
  )) {
    const since = time(tokens);
    const pane = tokens.pane;
    const paneEvents =
      pane === undefined ? [] : (grouped.byPane.get(pane) ?? []);
    if (
      silentAt - since <= SILENCE_SECONDS * 1000 ||
      answeredSince(
        grouped.results.get(session) ?? [],
        paneEvents,
        since,
        silentAt,
      )
    ) {
      continue;
    }
    if (pane !== undefined && hasOpenBackground(paneEvents, pane, silentAt)) {
      backgroundExcluded += 1;
    } else if (
      pane !== undefined &&
      hasOpenQuestion([...paneEvents, ...grouped.replies], pane, silentAt)
    ) {
      questionExcluded += 1;
    } else {
      silentSessions += 1;
    }
  }
  return {
    silenceSeconds: SILENCE_SECONDS,
    recorded,
    silentSessions,
    backgroundExcluded,
    questionExcluded,
  };
}
