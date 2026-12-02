import type { Status, Terminal } from "../terminal/index.js";
import type { EventInput } from "./schema.js";
import type { Kind, TerminalStatus } from "./schema-kinds.js";

const SESSION_LABEL = "kore-session";

const KIND_OF: Record<TerminalStatus, Kind> = {
  working: "pane.busy",
  idle: "pane.waiting",
  done: "pane.waiting",
  blocked: "pane.stalled",
  error: "pane.stalled",
  finished: "pane.finished",
  unreported: "pane.spawned",
};

export interface Reading {
  status: TerminalStatus;
  turn: number;
}

function readingOf(terminal: Terminal): Reading {
  const status: Status | "finished" | "unreported" =
    terminal.state === "finished"
      ? "finished"
      : (terminal.status ?? "unreported");
  return { status, turn: terminal.turn ?? 0 };
}

export function lastReadings(
  events: readonly EventInput[],
): Map<string, Reading> {
  const last = new Map<string, Reading>();
  for (const event of events) {
    if (
      event.source === "terminal" &&
      event.pane !== undefined &&
      event.status !== undefined &&
      event.turn !== undefined
    ) {
      last.set(event.pane, { status: event.status, turn: event.turn });
    }
  }
  return last;
}

export function planTerminals(
  terminals: readonly Terminal[],
  last: ReadonlyMap<string, Reading>,
  occurredAt: string,
): { events: EventInput[]; last: Map<string, Reading> } {
  const next = new Map(last);
  const events: EventInput[] = [];
  for (const terminal of terminals) {
    const session = terminal.labels[SESSION_LABEL];
    if (session === undefined) {
      continue;
    }
    const reading = readingOf(terminal);
    const seen = next.get(terminal.id);
    if (
      seen !== undefined &&
      seen.status === reading.status &&
      seen.turn === reading.turn
    ) {
      continue;
    }
    next.set(terminal.id, reading);
    events.push({
      source: "terminal",
      kind: KIND_OF[reading.status],
      occurredAt,
      pane: terminal.id,
      session,
      status: reading.status,
      turn: reading.turn,
    });
  }
  return { events, last: next };
}
