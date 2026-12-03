import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";

export const NO_IDEA = "none";

export interface WriterLink {
  number: number;
  idea: string | undefined;
}

export function ideaKey(idea: string): string {
  return /^[1-9]\d*$/.test(idea) ? `#${idea}` : idea;
}

function pollIdeas(events: LedgerEvent[]): Map<number, string> {
  const earliest = new Map<number, { at: number; idea: string }>();
  for (const e of events) {
    if (
      e.source !== "github" ||
      (e.kind !== "pr.opened" && e.kind !== "pr.merged") ||
      e.number === undefined ||
      e.idea === undefined
    ) {
      continue;
    }
    const at = time(e);
    const seen = earliest.get(e.number);
    if (seen === undefined || at < seen.at) {
      earliest.set(e.number, { at, idea: e.idea });
    }
  }
  return new Map([...earliest].map(([number, v]) => [number, v.idea]));
}

export function writerLinks(events: LedgerEvent[]): Map<string, WriterLink> {
  const polled = pollIdeas(events);
  const first = new Map<string, { at: number; link: WriterLink }>();
  for (const e of events) {
    if (
      e.kind !== "pr.linked" ||
      e.number === undefined ||
      e.agent === undefined
    ) {
      continue;
    }
    const at = time(e);
    const seen = first.get(e.agent);
    if (seen !== undefined && seen.at <= at) {
      continue;
    }
    const named = e.idea === undefined ? polled.get(e.number) : e.idea;
    first.set(e.agent, {
      at,
      link: {
        number: e.number,
        idea:
          named === undefined || named === NO_IDEA ? undefined : ideaKey(named),
      },
    });
  }
  return new Map([...first].map(([agent, v]) => [agent, v.link]));
}
