import type { LedgerEvent } from "../ledger/index.js";
import { minOf } from "./fold.js";
import { time } from "./github-waits.js";

export function withPaneAgents(events: LedgerEvent[]): LedgerEvent[] {
  const named = new Map<string, { at: number; agent: string }[]>();
  for (const e of events) {
    if (e.pane !== undefined && e.agent !== undefined) {
      named.set(e.pane, [
        ...(named.get(e.pane) ?? []),
        { at: time(e), agent: e.agent },
      ]);
    }
  }
  for (const list of named.values()) {
    list.sort((a, b) => a.at - b.at);
  }
  return events.map((e) => {
    if (e.agent !== undefined || e.pane === undefined) {
      return e;
    }
    const agent = (named.get(e.pane) ?? []).findLast(
      (n) => n.at <= time(e),
    )?.agent;
    return agent === undefined ? e : { ...e, agent };
  });
}

export function stampLanded(events: LedgerEvent[]): number | undefined {
  const stamped = events
    .filter((e) => e.source === "claude" && e.agent !== undefined)
    .map(time);
  return stamped.length === 0 ? undefined : minOf(stamped);
}
