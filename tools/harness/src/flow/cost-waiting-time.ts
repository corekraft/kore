import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import type { Span } from "./scope.js";
import { keyOf } from "./cost-waiting-support.js";

type State = "active" | "waiting" | "closed";

const STATE_AFTER: Record<string, State> = {
  "session.start": "active",
  "tool.start": "active",
  "tool.end": "active",
  "pane.spawned": "active",
  "pane.busy": "active",
  "pane.waiting": "waiting",
  "pane.closed": "closed",
  "session.stop": "closed",
};

function stateOf(event: LedgerEvent): State | undefined {
  if (event.kind === "pane.finished" && event.source === "terminal") {
    return "closed";
  }
  return Object.hasOwn(STATE_AFTER, event.kind)
    ? STATE_AFTER[event.kind]
    : undefined;
}

const LIFE_STARTS = new Set(["pane.spawned", "session.start"]);

export interface SessionSeconds {
  active: number;
  waiting: number;
}

function chargeSession(items: LedgerEvent[], window: Span): SessionSeconds {
  const seconds: SessionSeconds = { active: 0, waiting: 0 };
  let closed = false;
  items.forEach((event, i) => {
    if (closed) {
      if (!LIFE_STARTS.has(event.kind)) {
        return;
      }
      closed = false;
    }
    const state = stateOf(event);
    const next = items[i + 1];
    if (state === "closed") {
      closed = true;
    } else if (state !== undefined && next !== undefined) {
      const from = Math.max(time(event), window[0]);
      const to = Math.min(time(next), window[1]);
      if (to > from) {
        seconds[state] += (to - from) / 1000;
      }
    }
  });
  return seconds;
}

export function secondsBySession(
  events: LedgerEvent[],
  window: Span,
): Map<string, SessionSeconds> {
  const byKey = new Map<string, LedgerEvent[]>();
  for (const event of events) {
    const key = keyOf(event);
    if (key !== undefined && stateOf(event) !== undefined) {
      const list = byKey.get(key);
      if (list) {
        list.push(event);
      } else {
        byKey.set(key, [event]);
      }
    }
  }
  return new Map(
    [...byKey].map(([key, items]) => [
      key,
      chargeSession(
        items.sort((a, b) => time(a) - time(b)),
        window,
      ),
    ]),
  );
}
