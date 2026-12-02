import type { LedgerEvent } from "../ledger/index.js";
import { stampLanded, withPaneAgents } from "./agents.js";
import { attribute } from "./attribution.js";
import { maxOf, minOf } from "./fold.js";
import { REPOSITORY_KINDS } from "./outcomes.js";
import { githubSpans, time, type GithubWait } from "./github-waits.js";
import type { Span } from "./intervals.js";
import { inWindow, type Scope } from "./scope.js";

export function groupByIdea(all: LedgerEvent[], window: Span) {
  const named = withPaneAgents(all);
  const events = named.filter((e) => !REPOSITORY_KINDS.has(e.kind));
  const ideaOf = attribute(events);
  const byIdea = new Map<string, LedgerEvent[]>();
  let unattributed = 0;
  const orphans: LedgerEvent[] = [];
  for (const event of events) {
    const idea = ideaOf.get(event.id);
    if (idea === undefined) {
      if (inWindow(window, time(event))) {
        unattributed += 1;
        orphans.push(event);
      }
    } else {
      const list = byIdea.get(idea);
      if (list) {
        list.push(event);
      } else {
        byIdea.set(idea, [event]);
      }
    }
  }
  return { byIdea, unattributed, orphans, named, landed: stampLanded(all) };
}

export function reach(own: LedgerEvent[], waits: GithubWait[]): number {
  return Math.max(maxOf(own.map(time)), maxOf(waits.map(([, , stop]) => stop)));
}

export function select(
  byIdea: Map<string, LedgerEvent[]>,
  { ideas }: Scope,
  window: Span,
  asOf: number,
) {
  const kept = new Map<string, { own: LedgerEvent[]; waits: GithubWait[] }>();
  for (const [idea, own] of byIdea) {
    const waits = githubSpans(own, asOf);
    const first = minOf(own.map(time));
    if (
      (ideas === null || ideas.includes(idea)) &&
      first < window[1] &&
      reach(own, waits) >= window[0]
    ) {
      kept.set(idea, { own, waits });
    }
  }
  return kept;
}
