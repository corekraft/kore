import type { LedgerEvent } from "../ledger/index.js";

export interface OwnerQuestion {
  readonly idea: string;
  readonly category: string;
  readonly since: string;
  readonly blocking: boolean;
}

const at = (event: LedgerEvent): number => Date.parse(event.occurredAt);

export function openOwnerQuestions(
  events: readonly LedgerEvent[],
): OwnerQuestion[] {
  const marks = events.filter((event) => event.kind === "decision.blocking");
  const questions = events
    .filter(
      (event) =>
        event.kind === "decision.routed" &&
        event.route === "owner" &&
        event.idea !== undefined,
    )
    .map((event): OwnerQuestion => {
      const idea = event.idea as string;
      const blocking = marks.some(
        (mark) => mark.idea === idea && at(mark) >= at(event),
      );
      return {
        idea,
        category: event.label ?? "unclassified",
        since: event.occurredAt,
        blocking,
      };
    });
  return questions.sort(
    (a, b) =>
      Number(b.blocking) - Number(a.blocking) ||
      Date.parse(a.since) - Date.parse(b.since),
  );
}
