import type { LedgerEvent } from "../ledger/index.js";

const NO_IDEA = "none";

export function namedIdea(event: LedgerEvent): string | undefined {
  if (event.kind === "pr.linked" && event.idea === NO_IDEA) {
    return undefined;
  }
  return event.idea;
}

export function attribute(
  events: LedgerEvent[],
): Map<string, string | undefined> {
  const byActor = new Map<string, string>();
  const actors = (e: LedgerEvent) =>
    [e.pane && `pane:${e.pane}`, e.session && `session:${e.session}`].filter(
      (a): a is string => typeof a === "string",
    );
  for (const event of events) {
    const idea = event.kind === "pr.linked" ? undefined : namedIdea(event);
    if (idea !== undefined) {
      for (const actor of actors(event)) {
        byActor.set(actor, idea);
      }
    }
  }
  const result = new Map<string, string | undefined>();
  for (const event of events) {
    const own = event.kind.startsWith("issue.")
      ? `#${event.number}`
      : undefined;
    const inherited = actors(event)
      .map((a) => byActor.get(a))
      .find((i) => i !== undefined);
    result.set(event.id, namedIdea(event) ?? own ?? inherited);
  }
  return result;
}
