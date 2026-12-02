import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const JUDGMENT_CONTEXT_LIMIT = 60_000;

const JUDGMENT_ROLE = "judgment";

export interface JudgmentPaneContext {
  session: string;
  idea?: string;
  tokens: number;
}

export interface JudgmentContexts {
  limit: number;
  panes: number;
  over: JudgmentPaneContext[];
}

const namesOf = (event: LedgerEvent): string[] =>
  [event.agent, event.session, event.pane].filter(
    (name): name is string => name !== undefined,
  );

export function judgmentContexts(
  events: LedgerEvent[],
  window: Span,
): JudgmentContexts {
  const keyOf = new Map<string, string>();
  const ideaOf = new Map<string, string>();
  for (const event of events) {
    if (
      event.kind !== "session.launch" ||
      event.role !== JUDGMENT_ROLE ||
      !inWindow(window, time(event))
    ) {
      continue;
    }
    const key = event.agent ?? event.session ?? event.pane;
    if (key === undefined) {
      continue;
    }
    if (event.idea !== undefined) {
      ideaOf.set(key, event.idea);
    }
    for (const name of namesOf(event)) {
      keyOf.set(name, key);
    }
  }

  const peak = new Map<string, number>();
  for (const event of events) {
    if (
      event.kind !== "token.usage" ||
      event.tokens === undefined ||
      !inWindow(window, time(event))
    ) {
      continue;
    }
    const key = namesOf(event)
      .map((name) => keyOf.get(name))
      .find((found) => found !== undefined);
    if (key !== undefined) {
      peak.set(key, Math.max(peak.get(key) ?? 0, event.tokens));
    }
  }

  const over = [...peak]
    .filter(([, tokens]) => tokens > JUDGMENT_CONTEXT_LIMIT)
    .map(([session, tokens]) => {
      const idea = ideaOf.get(session);
      return idea === undefined
        ? { session, tokens }
        : { session, idea, tokens };
    })
    .sort((a, b) => b.tokens - a.tokens || a.session.localeCompare(b.session));

  return { limit: JUDGMENT_CONTEXT_LIMIT, panes: peak.size, over };
}
