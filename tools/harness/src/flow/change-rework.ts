import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { linkedAgents, pricedLaunches, writerGroup } from "./writer-join.js";

export function reworkByChange(events: LedgerEvent[]): Map<number, number> {
  const launches = pricedLaunches(events);
  const panes = new Set(
    launches.flatMap((l) => (l.pane === undefined ? [] : [l.pane])),
  );
  const agents = linkedAgents(events);
  const sendBacks = events.flatMap((e) => {
    if (e.kind !== "send-back" || e.number === undefined) {
      return [];
    }
    const agent = agents.get(e.number);
    const group =
      agent === undefined ? [] : (writerGroup(launches, agent) ?? []);
    return [{ number: e.number, at: time(e), group: new Set(group) }];
  });
  const counts = new Map<number, number>();
  for (const e of events) {
    if (
      e.kind !== "session.send" ||
      e.pane === undefined ||
      e.agent === undefined ||
      !panes.has(e.pane)
    ) {
      continue;
    }
    const at = time(e);
    const agent = e.agent;
    const sentBack = new Set(
      sendBacks
        .filter((sb) => sb.at < at && sb.group.has(agent))
        .map((sb) => sb.number),
    );
    for (const number of sentBack) {
      counts.set(number, (counts.get(number) ?? 0) + 1);
    }
  }
  return counts;
}
