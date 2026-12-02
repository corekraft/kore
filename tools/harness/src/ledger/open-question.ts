import type { LedgerEvent } from "./schema.js";

const time = (event: LedgerEvent): number => Date.parse(event.occurredAt);

export function hasOpenQuestion(
  events: readonly LedgerEvent[],
  pane: string,
  at: number,
): boolean {
  const posted = events.filter(
    (e) =>
      e.kind === "decision.routed" &&
      e.route === "owner" &&
      e.pane === pane &&
      e.number !== undefined &&
      time(e) <= at,
  );
  return posted.some(
    (question) =>
      !events.some(
        (e) =>
          e.kind === "owner.replied" &&
          e.number === question.number &&
          time(e) >= time(question) &&
          time(e) <= at,
      ),
  );
}
