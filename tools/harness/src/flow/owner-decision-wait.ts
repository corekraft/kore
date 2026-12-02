import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import type { Span } from "./intervals.js";

const OWNER_WAIT_LABEL = "needs-info";

export interface OwnerDecisionWait {
  resolved: Span[];
  open: Span[];
}

const WAIT_KINDS = new Set<LedgerEvent["kind"]>([
  "issue.labelled",
  "issue.unlabelled",
  "issue.closed",
]);

interface Stamped {
  event: LedgerEvent;
  at: number;
}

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

function clipped(window: Span, from: number, to: number): Span | undefined {
  const start = Math.max(from, window[0]);
  return to > start ? [start, to] : undefined;
}

const endsSpan = (event: LedgerEvent) =>
  event.kind === "issue.closed" ||
  (event.kind === "issue.unlabelled" && event.label === OWNER_WAIT_LABEL);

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
