import type { LedgerEvent } from "./schema.js";

export function hasOpenBackground(
  events: readonly LedgerEvent[],
  pane: string,
  at: number,
): boolean {
  let started: number | undefined;
  let finished: number | undefined;
  for (const event of events) {
    const when = Date.parse(event.occurredAt);
    if (event.pane !== pane || when > at) {
      continue;
    }
    if (event.kind === "tool.start" && event.background === true) {
      started = Math.max(started ?? when, when);
    } else if (event.kind === "pane.finished") {
      finished = Math.max(finished ?? when, when);
    }
  }
  return (
    started !== undefined && (finished === undefined || started > finished)
  );
}
