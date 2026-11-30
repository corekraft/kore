// The slot wait (plan 18, step 1a): the spans an issue waits from ready to a session spawned for it.
// Pure: the events and the as-of time come in; nothing is read from GitHub or the clock.
import type { LedgerEvent } from "../ledger/index.js";
import { minOf } from "./fold.js";
import type { Span } from "./intervals.js";

export interface SlotWaits {
  /** Spans that ended before the as-of time: a session was spawned for the issue, or it became ready again. */
  resolved: Span[];
  /** Spans still open at the as-of time; each runs to it. */
  open: Span[];
}

/** An issue.ready event: the issue, and when its readiness began. */
interface Readiness {
  number: number;
  at: number;
}

/** A session.launch that names an idea, and when it launched. */
interface Spawn {
  idea: string;
  at: number;
}

const timeOf = (event: LedgerEvent): number => Date.parse(event.occurredAt);

/** Whether an idea names the issue, written as its number or with its hash (`#338`). */
const namesIssue = (idea: string, number: number): boolean =>
  idea === String(number) || idea === `#${number}`;

/**
 * The readiness events up to as-of, earliest first. A re-poll repeats an
 * event's id, so each readiness counts once.
 */
function readinessesOf(events: LedgerEvent[], end: number): Readiness[] {
  const seen = new Map<string, Readiness>();
  for (const event of events) {
    const at = timeOf(event);
    if (
      event.kind === "issue.ready" &&
      event.number !== undefined &&
      at <= end &&
      !seen.has(event.id)
    ) {
      seen.set(event.id, { number: event.number, at });
    }
  }
  return [...seen.values()].sort((a, b) => a.at - b.at);
}

/** The session launches up to as-of that name an idea. */
function spawnsOf(events: LedgerEvent[], end: number): Spawn[] {
  const out: Spawn[] = [];
  for (const event of events) {
    const at = timeOf(event);
    if (
      event.kind === "session.launch" &&
      event.idea !== undefined &&
      at <= end
    ) {
      out.push({ idea: event.idea, at });
    }
  }
  return out;
}

/**
 * The first spawn for a readiness's issue: at or after the readiness, and before
 * the issue's next readiness when it has one.
 */
function firstSpawn(
  readiness: Readiness,
  next: Readiness | undefined,
  spawns: Spawn[],
): number | undefined {
  const inSpan = spawns
    .filter(
      (spawn) =>
        namesIssue(spawn.idea, readiness.number) &&
        spawn.at >= readiness.at &&
        (next === undefined || spawn.at < next.at),
    )
    .map((spawn) => spawn.at);
  return inSpan.length === 0 ? undefined : minOf(inSpan);
}

/**
 * The spans the issues wait in ready-for-agent before a session is spawned for
 * them, from the issue.ready and session.launch events and the as-of time. A
 * readiness's span ends at the first spawn for its issue; a new readiness of
 * the same issue after a re-block ends the earlier span there, so the two never
 * overlap. A span with no end before as-of runs to it. Zero-length spans are
 * dropped.
 */
export function slotWaits(events: LedgerEvent[], asOf: Date): SlotWaits {
  const end = asOf.getTime();
  const readinesses = readinessesOf(events, end);
  const spawns = spawnsOf(events, end);
  const resolved: Span[] = [];
  const open: Span[] = [];
  for (const [index, readiness] of readinesses.entries()) {
    const next = readinesses
      .slice(index + 1)
      .find((later) => later.number === readiness.number);
    const spawnedAt = firstSpawn(readiness, next, spawns);
    const endedAt = spawnedAt ?? next?.at;
    if (endedAt !== undefined) {
      if (endedAt > readiness.at) {
        resolved.push([readiness.at, endedAt]);
      }
    } else if (end > readiness.at) {
      open.push([readiness.at, end]);
    }
  }
  return { resolved, open };
}
