// Stalled panes from two independent sources (#854, parent #818). The detector's
// pane.stalled events are one count. The other is token-usage silence, which the
// detector never reads: a session whose last token.usage is more than the limit
// before the measuring point, with no RESULT since, no background command open on its
// pane, and no open reserved question on it (#854). The limit is a placeholder the owner
// tunes from this report.

import {
  hasOpenBackground,
  hasOpenQuestion,
  type LedgerEvent,
} from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

/** Token silence longer than this is a stall: above the host's 10 minute limit on a foreground command. */
export const SILENCE_SECONDS = 900;

export interface StalledPanes {
  /** The silence limit, in seconds, that a token-usage silence must exceed. */
  silenceSeconds: number;
  /** pane.stalled events the poll recorded in the window. */
  recorded: number;
  /** Silent sessions: the last token.usage is more than the limit before the measuring point, with no RESULT since (#1090). */
  silentSessions: number;
  /** Silent sessions left out because a background command was open on their pane. */
  backgroundExcluded: number;
  /** Silent sessions left out because their pane waits on an open reserved question (#854). */
  questionExcluded: number;
}

/** The latest token.usage of each session in the window, read no later than `silentAt`. */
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

/** The events the per-session checks read, grouped once so no check scans the whole list (#2773). */
interface Grouped {
  /** session.result events, by session. */
  results: Map<string, LedgerEvent[]>;
  /** Every event that names a pane, by pane, in ledger order. */
  byPane: Map<string, LedgerEvent[]>;
  /** owner.replied events. They name no pane, and the open-question check matches them by issue. */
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

/**
 * Whether a session printed a RESULT, or its pane did, after `since` and by `silentAt`.
 * `results` are the session's own session.result events; `paneEvents` are its pane's.
 */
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

/**
 * Counts the stalled panes in the window. Silence is measured at the earlier of the
 * window's end and the as-of time, so a report of an old window does not grow stale.
 */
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
