import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";
import { priceWeight } from "./writer-prices.js";

export interface PricedLaunch {
  agent: string | undefined;
  pane: string | undefined;
  tier: string;
  idea: string | undefined;
  effort: string | undefined;
  tierReason: string | undefined;
  at: number;
}

export function pricedLaunches(events: LedgerEvent[]): PricedLaunch[] {
  return events
    .filter(
      (e) =>
        e.kind === "session.launch" &&
        e.role === "writer" &&
        e.tier !== undefined &&
        priceWeight(e.tier) !== undefined,
    )
    .map((e) => ({
      agent: e.agent,
      pane: e.pane,
      tier: e.tier as string,
      idea: e.idea,
      effort: e.effort,
      tierReason: e.tierReason,
      at: time(e),
    }));
}

function earliest(launches: PricedLaunch[]): PricedLaunch | undefined {
  return [...launches].sort((a, b) => a.at - b.at)[0];
}

export function linkedAgents(events: LedgerEvent[]): Map<number, string> {
  const first = new Map<number, { at: number; agent: string }>();
  for (const e of events) {
    if (
      e.kind !== "pr.linked" ||
      e.number === undefined ||
      e.agent === undefined
    ) {
      continue;
    }
    const at = time(e);
    const seen = first.get(e.number);
    if (seen === undefined || at < seen.at) {
      first.set(e.number, { at, agent: e.agent });
    }
  }
  return new Map([...first].map(([number, v]) => [number, v.agent]));
}

export function launchOfLinked(
  launches: PricedLaunch[],
  agent: string,
): PricedLaunch | undefined {
  const own = earliest(launches.filter((l) => l.agent === agent));
  if (own === undefined) {
    return undefined;
  }
  if (own.idea === undefined) {
    return own;
  }
  return earliest(launches.filter((l) => l.idea === own.idea));
}

export function tierOfLinked(
  launches: PricedLaunch[],
  agent: string,
): string | undefined {
  return launchOfLinked(launches, agent)?.tier;
}

export function writerGroup(
  launches: PricedLaunch[],
  agent: string,
): string[] | undefined {
  const own = earliest(launches.filter((l) => l.agent === agent));
  if (own === undefined) {
    return undefined;
  }
  if (own.idea === undefined) {
    return [agent];
  }
  const sharing = launches
    .filter((l) => l.idea === own.idea)
    .map((l) => l.agent)
    .filter((name): name is string => name !== undefined);
  return [...new Set([agent, ...sharing])];
}

export function mergedTierJoins(
  events: LedgerEvent[],
  span: Span,
): {
  joined: Map<string, number>;
  numbers: Map<string, number[]>;
  unjoinable: number;
} {
  const launches = pricedLaunches(events);
  const agents = linkedAgents(events);
  const joined = new Map<string, number>();
  const numbers = new Map<string, number[]>();
  let unjoinable = 0;
  for (const e of events) {
    if (e.kind !== "pr.merged" || !inWindow(span, time(e))) {
      continue;
    }
    const agent = e.number === undefined ? undefined : agents.get(e.number);
    const tier =
      agent === undefined ? undefined : tierOfLinked(launches, agent);
    if (tier === undefined || e.number === undefined) {
      unjoinable += 1;
    } else {
      joined.set(tier, (joined.get(tier) ?? 0) + 1);
      const list = numbers.get(tier);
      if (list) {
        list.push(e.number);
      } else {
        numbers.set(tier, [e.number]);
      }
    }
  }
  return { joined, numbers, unjoinable };
}
