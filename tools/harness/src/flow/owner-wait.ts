import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export interface WaitingOnPerson {
  questions: number;
  answered: number;
  unanswered: number;
  waitingSeconds: number;
  perQuestionSeconds: number | null;
}

const actorOf = (e: LedgerEvent): string | undefined => e.pane ?? e.session;

export function waitingOnPerson(
  events: LedgerEvent[],
  window: Span,
  asOf: Date,
): WaitingOnPerson {
  const clipEnd = Math.min(window[1], asOf.getTime());
  const byActor = new Map<string, LedgerEvent[]>();
  for (const event of events) {
    const actor = actorOf(event);
    if (actor !== undefined) {
      const list = byActor.get(actor);
      if (list) {
        list.push(event);
      } else {
        byActor.set(actor, [event]);
      }
    }
  }
  const questions = events.filter(
    (e) => e.kind === "owner.asked" && inWindow(window, time(e)),
  );
  let answered = 0;
  let totalMs = 0;
  for (const question of questions) {
    const from = time(question);
    const actor = actorOf(question);
    const next = (actor === undefined ? [] : (byActor.get(actor) ?? []))
      .map(time)
      .filter((at) => at > from)
      .sort((a, b) => a - b)[0];
    const isAnswered = next !== undefined && next <= clipEnd;
    answered += isAnswered ? 1 : 0;
    totalMs += Math.max(0, (isAnswered ? next : clipEnd) - from);
  }
  const count = questions.length;
  return {
    questions: count,
    answered,
    unanswered: count - answered,
    waitingSeconds: Math.round(totalMs / 1000),
    perQuestionSeconds: count === 0 ? null : Math.round(totalMs / 1000 / count),
  };
}
