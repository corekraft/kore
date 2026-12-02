import type { LedgerEvent } from "../ledger/index.js";
import { closedIdeas, trailingMetric, type CostMetric } from "./cost.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const MAIN_SESSION = "main session";

export interface FollowUpSender {
  sender: string;
  events: number;
}

export interface FollowUps {
  writerSessions: number;
  bySender: FollowUpSender[];
}

export interface FollowUpMetrics {
  followUpsPerWriterSession: CostMetric;
  mainFollowUpsPerWriterSession: CostMetric;
  followUps: FollowUps;
}

const isWriterLaunch = (e: LedgerEvent) =>
  e.kind === "session.launch" && e.role === "writer";

const senderOf = (e: LedgerEvent) => e.senderRole ?? MAIN_SESSION;

function writerTraffic(own: LedgerEvent[]) {
  const launches = own.filter(isWriterLaunch);
  const panes = new Set(
    launches.map((e) => e.pane).filter((p): p is string => p !== undefined),
  );
  const sends = own.filter(
    (e) =>
      e.kind === "session.send" && e.pane !== undefined && panes.has(e.pane),
  );
  return { launches, sends };
}

export function followUpMetrics(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  trailingIdeas: number,
  maxIncrease: number,
): FollowUpMetrics {
  const closed = closedIdeas(byIdea, window)
    .map(({ idea, own }) => ({ idea, ...writerTraffic(own) }))
    .filter((c) => c.launches.length > 0);
  const per = (isCounted: (e: LedgerEvent) => boolean) =>
    trailingMetric(
      closed.map((c) => ({
        idea: c.idea,
        value: c.sends.filter(isCounted).length / c.launches.length,
      })),
      trailingIdeas,
      { maxIncrease },
    );
  return {
    followUpsPerWriterSession: per(() => true),
    mainFollowUpsPerWriterSession: per((e) => senderOf(e) === MAIN_SESSION),
    followUps: followUpsInWindow(byIdea, window),
  };
}

function followUpsInWindow(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
): FollowUps {
  const counts = new Map<string, number>();
  let writerSessions = 0;
  for (const own of byIdea.values()) {
    const { launches, sends } = writerTraffic(own);
    writerSessions += launches.filter((e) => inWindow(window, time(e))).length;
    for (const send of sends) {
      if (inWindow(window, time(send))) {
        const sender = senderOf(send);
        counts.set(sender, (counts.get(sender) ?? 0) + 1);
      }
    }
  }
  const bySender = [...counts]
    .map(([sender, events]) => ({ sender, events }))
    .sort((a, b) => b.events - a.events || a.sender.localeCompare(b.sender));
  return { writerSessions, bySender };
}
