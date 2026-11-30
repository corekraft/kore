// The owner decision wait (plan 18, step 1): the spans an issue waits on the owner. A span
// starts when the owner-wait label is added, and ends when the label is removed or the issue
// closes. A span still open at the as-of time runs to it. Pure: the events, the window and the
// as-of time come in; nothing is read from GitHub or the clock.
import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import type { Span } from "./intervals.js";

/**
 * The label that puts an issue in the owner's queue: the one `decision ask` adds (ADR 0120,
 * decision/ask.ts ASK_LABEL). Kept here as a constant so the flow domain does not import decision.
 */
const OWNER_WAIT_LABEL = "needs-info";

export interface OwnerDecisionWait {
  /** Spans that ended before the as-of time: the label was removed, or the issue closed. */
  resolved: Span[];
  /** Spans still open at the as-of time; each runs to it. */
  open: Span[];
}

/** The issue events that start or end a span. */
const WAIT_KINDS = new Set<LedgerEvent["kind"]>([
  "issue.labelled",
  "issue.unlabelled",
  "issue.closed",
]);

/** An issue event with its time, read once. */
interface Stamped {
  event: LedgerEvent;
  at: number;
}

/** The events of each issue that can start or end a span, each with its time, keyed by issue number. */
function byIssue(events: LedgerEvent[]): Stamped[][] {
  const groups = new Map<number, Stamped[]>();
  for (const event of events) {
    if (event.number !== undefined && WAIT_KINDS.has(event.kind)) {
      const stamped = { event, at: time(event) };
      const list = groups.get(event.number);
      if (list) {
        list.push(stamped);
      } else {
        groups.set(event.number, [stamped]);
      }
    }
  }
  return [...groups.values()];
}

/** Clips a span to start no earlier than the window; undefined when nothing of it is left. */
function clipped(window: Span, from: number, to: number): Span | undefined {
  const start = Math.max(from, window[0]);
  return to > start ? [start, to] : undefined;
}

/** Whether an event ends the span its label started: the owner-wait label removed, or the issue closed. */
const endsSpan = (event: LedgerEvent) =>
  event.kind === "issue.closed" ||
  (event.kind === "issue.unlabelled" && event.label === OWNER_WAIT_LABEL);

/** One issue's spans, its events in time order and read up to `clipEnd`. */
function issueWaits(
  events: Stamped[],
  window: Span,
  clipEnd: number,
): OwnerDecisionWait {
  const sorted = [...events].sort((a, b) => a.at - b.at);
  const resolved: Span[] = [];
  let since: number | undefined;
  for (const { event, at } of sorted) {
    if (at > clipEnd) {
      break;
    }
    if (event.kind === "issue.labelled" && event.label === OWNER_WAIT_LABEL) {
      since ??= at;
    } else if (since !== undefined && endsSpan(event)) {
      const span = clipped(window, since, at);
      if (span !== undefined) {
        resolved.push(span);
      }
      since = undefined;
    }
    if (event.kind === "issue.closed") {
      break;
    }
  }
  const open =
    since === undefined ? undefined : clipped(window, since, clipEnd);
  return { resolved, open: open === undefined ? [] : [open] };
}

/** The spans of the owner-wait label across the issues, each clipped to the window; the open ones run to `asOf` or the window's end. */
export function ownerDecisionWaits(
  events: LedgerEvent[],
  window: Span,
  asOf: Date,
): OwnerDecisionWait {
  const clipEnd = Math.min(window[1], asOf.getTime());
  const resolved: Span[] = [];
  const open: Span[] = [];
  for (const issue of byIssue(events)) {
    const waits = issueWaits(issue, window, clipEnd);
    for (const span of waits.resolved) {
      resolved.push(span);
    }
    for (const span of waits.open) {
      open.push(span);
    }
  }
  const byStart = (a: Span, b: Span) => a[0] - b[0] || a[1] - b[1];
  return { resolved: resolved.sort(byStart), open: open.sort(byStart) };
}
