import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const TOP_CALLERS = 10;

export interface GithubCaller {
  role: string | null;
  command: string;
  requests: number;
}

export interface PullRequestRequests {
  number: number;
  requests: number;
}

export interface GithubCallers {
  requests: number;
  callers: GithubCaller[];
  pulls: PullRequestRequests[];
  unattributed: number;
}

interface Link {
  at: number;
  number: number;
}

function linksByAgent(events: LedgerEvent[]): Map<string, Link[]> {
  const links = new Map<string, Link[]>();
  for (const e of events) {
    if (
      e.kind !== "pr.linked" ||
      e.number === undefined ||
      e.agent === undefined
    ) {
      continue;
    }
    const list = links.get(e.agent) ?? [];
    list.push({ at: time(e), number: e.number });
    links.set(e.agent, list);
  }
  for (const list of links.values()) {
    list.sort((a, b) => a.at - b.at);
  }
  return links;
}

function linkedBefore(
  links: Map<string, Link[]>,
  agent: string,
  at: number,
): number | undefined {
  let number: number | undefined;
  for (const link of links.get(agent) ?? []) {
    if (link.at <= at) {
      number = link.number;
    }
  }
  return number;
}

function mergedIn(events: LedgerEvent[], span: Span): Set<number> {
  const merged = new Set<number>();
  for (const e of events) {
    if (
      e.kind === "pr.merged" &&
      e.number !== undefined &&
      inWindow(span, time(e))
    ) {
      merged.add(e.number);
    }
  }
  return merged;
}

const byLargest = (a: GithubCaller, b: GithubCaller) =>
  b.requests - a.requests ||
  (a.role ?? "").localeCompare(b.role ?? "") ||
  a.command.localeCompare(b.command);

export function githubCallers(
  events: LedgerEvent[],
  span: Span,
): GithubCallers {
  const calls = events.filter(
    (e) => e.kind === "github.call" && inWindow(span, time(e)),
  );
  const links = linksByAgent(events);
  const pulls = new Map<number, number>(
    [...mergedIn(events, span)].sort((a, b) => a - b).map((n) => [n, 0]),
  );
  const callers = new Map<string, GithubCaller>();
  let attributed = 0;

  for (const call of calls) {
    const role = call.role ?? null;
    const command = call.label ?? "";
    const key = JSON.stringify([role, command]);
    const caller = callers.get(key) ?? { role, command, requests: 0 };
    caller.requests += 1;
    callers.set(key, caller);

    const pull =
      call.agent === undefined
        ? undefined
        : linkedBefore(links, call.agent, time(call));
    if (pull !== undefined && pulls.has(pull)) {
      pulls.set(pull, (pulls.get(pull) ?? 0) + 1);
      attributed += 1;
    }
  }

  return {
    requests: calls.length,
    callers: [...callers.values()].sort(byLargest).slice(0, TOP_CALLERS),
    pulls: [...pulls].map(([number, requests]) => ({ number, requests })),
    unattributed: calls.length - attributed,
  };
}
