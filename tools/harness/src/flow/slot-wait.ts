import type { LedgerEvent } from "../ledger/index.js";
import { minOf } from "./fold.js";
import { time } from "./github-waits.js";
import type { Span } from "./intervals.js";

export interface SlotWaits {
  resolved: Span[];
  open: Span[];
}

interface Readiness {
  number: number;
  at: number;
}

interface Spawn {
  idea: string;
  at: number;
}

const namesIssue = (idea: string, number: number): boolean =>
  idea === String(number) || idea === `#${number}`;

function marksOf(
  events: LedgerEvent[],
  end: number,
): { readinesses: Readiness[]; spawns: Spawn[] } {
  const seen = new Map<string, Readiness>();
  const spawns: Spawn[] = [];
  for (const event of events) {
    const at = time(event);
    if (at > end) {
      continue;
    }
    if (
      event.kind === "issue.ready" &&
      event.number !== undefined &&
      !seen.has(event.id)
    ) {
      seen.set(event.id, { number: event.number, at });
    } else if (event.kind === "session.launch" && event.idea !== undefined) {
      spawns.push({ idea: event.idea, at });
    }
  }
  const readinesses = [...seen.values()].sort((a, b) => a.at - b.at);
  return { readinesses, spawns };
}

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

export function slotWaits(events: LedgerEvent[], asOf: Date): SlotWaits {
  const end = asOf.getTime();
  const { readinesses, spawns } = marksOf(events, end);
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
