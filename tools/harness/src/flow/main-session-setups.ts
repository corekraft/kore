import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { tokenSession } from "./merged-tokens.js";
import { inWindow, type Span } from "./scope.js";
import { roleResolver } from "./stage-of.js";
import { MAIN_SESSION_MODEL } from "./writer-usage.js";

export type SetupLabel =
  "control" | "early compaction" | "Haiku" | "not set" | "insufficient";

export interface Stretch {
  session: string;
  model: string | null;
  largestPrompt: number | null;
  label: SetupLabel;
  reason?: string;
}

export type MainSessionSetups =
  | { status: "insufficient"; reason: string }
  | {
      status: "ok";
      compactionCap: number | null;
      stretches: Stretch[];
    };

const NO_STRETCH = "no main-session reading recorded in the window";
const NO_READING = "no token.split reading recorded for the session";

interface Reading {
  session: string;
  model: string;
  largestPrompt: number;
}

function labelOf(
  reading: Reading,
  cap: number | undefined,
): Pick<Stretch, "label" | "reason"> {
  if (cap === undefined) {
    return { label: "not set" };
  }
  if (/haiku/i.test(reading.model)) {
    return { label: "Haiku" };
  }
  if (reading.model === MAIN_SESSION_MODEL) {
    return {
      label: reading.largestPrompt > cap ? "control" : "early compaction",
    };
  }
  return {
    label: "insufficient",
    reason: `model ${reading.model} is neither the main-session model nor Haiku`,
  };
}

function readingsIn(
  events: LedgerEvent[],
  window: Span,
  hasRole: (event: LedgerEvent) => boolean,
): Map<string, Reading> {
  const readings = new Map<string, Reading>();
  const inside = events.filter(
    (e) =>
      e.kind === "token.split" &&
      e.model !== undefined &&
      e.largestPrompt !== undefined &&
      !hasRole(e) &&
      inWindow(window, time(e)),
  );
  for (const e of inside) {
    const session = tokenSession(e);
    const key = `${session}\u0000${e.model}`;
    readings.set(key, { session, model: e.model ?? "", largestPrompt: 0 });
  }
  for (const e of events) {
    const key = `${tokenSession(e)}\u0000${e.model}`;
    const seen = readings.get(key);
    if (
      seen !== undefined &&
      e.kind === "token.split" &&
      time(e) < window[1] &&
      (e.largestPrompt ?? 0) > seen.largestPrompt
    ) {
      seen.largestPrompt = e.largestPrompt ?? 0;
    }
  }
  return readings;
}

function bareSessions(
  events: LedgerEvent[],
  window: Span,
  hasRole: (event: LedgerEvent) => boolean,
  read: Set<string>,
): string[] {
  const bare = new Set<string>();
  for (const e of events) {
    const session = tokenSession(e);
    if (
      e.kind === "token.usage" &&
      !hasRole(e) &&
      inWindow(window, time(e)) &&
      !read.has(session)
    ) {
      bare.add(session);
    }
  }
  return [...bare];
}

export function mainSessionSetups(
  events: LedgerEvent[],
  window: Span,
  compactionCap: number | undefined,
): MainSessionSetups {
  const hasRole = roleResolver(events);
  const readings = [...readingsIn(events, window, hasRole).values()];
  const read = new Set(readings.map((r) => r.session));
  const stretches: Stretch[] = [
    ...readings.map((reading) => ({
      session: reading.session,
      model: reading.model,
      largestPrompt: reading.largestPrompt,
      ...labelOf(reading, compactionCap),
    })),
    ...bareSessions(events, window, hasRole, read).map((session): Stretch => ({
      session,
      model: null,
      largestPrompt: null,
      label: "insufficient",
      reason: NO_READING,
    })),
  ];
  if (stretches.length === 0) {
    return { status: "insufficient", reason: NO_STRETCH };
  }
  return { status: "ok", compactionCap: compactionCap ?? null, stretches };
}
