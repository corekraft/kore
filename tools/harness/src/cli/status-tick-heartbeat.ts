export const TICK_STARTED = "tick.started";

export const TICK_STOPPED = "tick.stopped";

export const TICK_HEARTBEAT_GAP_MS = 5 * 60 * 1000;

export interface TickEvent {
  kind: string;
  occurredAt: string;
}

export type TickHeartbeat =
  | { state: "none" }
  | { state: "running"; lastAt: string }
  | { state: "stopped"; at: string }
  | { state: "gap"; lastAt: string };

export function tickHeartbeat(
  events: readonly TickEvent[],
  now: Date,
  gapMs: number = TICK_HEARTBEAT_GAP_MS,
): TickHeartbeat {
  const beats = events.filter(
    (event) => event.kind === TICK_STARTED || event.kind === TICK_STOPPED,
  );
  if (beats.length === 0) {
    return { state: "none" };
  }
  const last = beats.reduce((latest, event) =>
    Date.parse(event.occurredAt) >= Date.parse(latest.occurredAt)
      ? event
      : latest,
  );
  if (last.kind === TICK_STOPPED) {
    return { state: "stopped", at: last.occurredAt };
  }
  const age = now.getTime() - Date.parse(last.occurredAt);
  return age > gapMs
    ? { state: "gap", lastAt: last.occurredAt }
    : { state: "running", lastAt: last.occurredAt };
}
