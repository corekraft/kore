import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { ownerMinutes } from "./outcomes.js";
import { inWindow, type Span } from "./scope.js";
import { median } from "./wip.js";
import {
  linkedAgents,
  mergedTierJoins,
  pricedLaunches,
  writerGroup,
  type PricedLaunch,
} from "./writer-join.js";

export type { PricedLaunch } from "./writer-join.js";

const round = (value: number) => Math.round(value * 10_000) / 10_000;

export interface RequestSplit {
  requests: number;
  over100k: number;
}

export interface TierFigureFields {
  rework: number;
  reworkPerMergedChange: number | null;
  ownerMinutes: number;
  ownerMinutesPerMergedChange: number | null;
  requests: number;
  over100kShare: number | null;
  firstPromptP50: number | null;
  firstPromptP90: number | null;
}

export const NO_TIER_FIELDS: TierFigureFields = {
  rework: 0,
  reworkPerMergedChange: null,
  ownerMinutes: 0,
  ownerMinutesPerMergedChange: null,
  requests: 0,
  over100kShare: null,
  firstPromptP50: null,
  firstPromptP90: null,
};

export function reworkSendsIn(
  events: LedgerEvent[],
  span: Span,
): Map<string, number> {
  const launches = pricedLaunches(events);
  const tierOfPane = new Map<string, string>();
  for (const launch of launches) {
    if (launch.pane !== undefined) {
      tierOfPane.set(launch.pane, launch.tier);
    }
  }
  const agents = linkedAgents(events);
  const sendBacks = events.flatMap((e) => {
    if (e.kind !== "send-back" || e.number === undefined) {
      return [];
    }
    const agent = agents.get(e.number);
    const group =
      agent === undefined ? [] : (writerGroup(launches, agent) ?? []);
    return [{ at: time(e), group: new Set(group) }];
  });
  const counts = new Map<string, number>();
  for (const e of events) {
    if (
      e.kind !== "session.send" ||
      e.pane === undefined ||
      e.agent === undefined ||
      !inWindow(span, time(e))
    ) {
      continue;
    }
    const tier = tierOfPane.get(e.pane);
    const at = time(e);
    const agent = e.agent;
    const reworked = sendBacks.some((sb) => sb.at < at && sb.group.has(agent));
    if (tier !== undefined && reworked) {
      counts.set(tier, (counts.get(tier) ?? 0) + 1);
    }
  }
  return counts;
}

export function ownerMinutesIn(
  events: LedgerEvent[],
  span: Span,
  numbers: number[],
): number {
  const joined = new Set(numbers);
  return ownerMinutes(
    events
      .filter(
        (e) =>
          e.kind === "owner.action" &&
          e.number !== undefined &&
          joined.has(e.number) &&
          inWindow(span, time(e)),
      )
      .map(time),
  );
}

function requestsBefore(
  events: LedgerEvent[],
  tierOf: Map<string, string>,
  before: number,
): Map<string, Map<string, { at: number; low: number; high: number }>> {
  const latest = new Map<
    string,
    Map<string, { at: number; low: number; high: number }>
  >();
  for (const e of events) {
    if (
      e.kind !== "token.split" ||
      e.agent === undefined ||
      e.model === undefined ||
      !tierOf.has(e.agent)
    ) {
      continue;
    }
    const at = time(e);
    if (at >= before) {
      continue;
    }
    const byModel = latest.get(e.agent) ?? new Map();
    const seen = byModel.get(e.model);
    if (seen === undefined || at >= seen.at) {
      byModel.set(e.model, {
        at,
        low: e.lowRequests ?? 0,
        high: e.highRequests ?? 0,
      });
    }
    latest.set(e.agent, byModel);
  }
  return latest;
}

export function requestSplitIn(
  events: LedgerEvent[],
  span: Span,
): Map<string, RequestSplit> {
  const tierOf = new Map<string, string>();
  for (const launch of pricedLaunches(events)) {
    if (launch.agent !== undefined) {
      tierOf.set(launch.agent, launch.tier);
    }
  }
  const end = requestsBefore(events, tierOf, span[1]);
  const start = requestsBefore(events, tierOf, span[0]);
  const split = new Map<string, RequestSplit>();
  for (const [agent, models] of end) {
    const tier = tierOf.get(agent);
    if (tier === undefined) {
      continue;
    }
    for (const [model, now] of models) {
      const before = start.get(agent)?.get(model);
      const low = now.low - (before?.low ?? 0);
      const high = now.high - (before?.high ?? 0);
      const seen = split.get(tier) ?? { requests: 0, over100k: 0 };
      split.set(tier, {
        requests: seen.requests + low + high,
        over100k: seen.over100k + high,
      });
    }
  }
  return split;
}

export function firstRequestsByAgent(
  events: LedgerEvent[],
): Map<string, { at: number; prompt: number }> {
  const earliest = new Map<string, { at: number; prompt: number }>();
  for (const e of events) {
    if (
      e.kind !== "token.split" ||
      e.agent === undefined ||
      e.firstPrompt === undefined
    ) {
      continue;
    }
    const at = time(e);
    const seen = earliest.get(e.agent);
    if (seen === undefined || at < seen.at) {
      earliest.set(e.agent, { at, prompt: e.firstPrompt });
    }
  }
  return earliest;
}

export function firstPromptOf(
  events: LedgerEvent[],
  agent: string,
): number | undefined {
  return firstRequestsByAgent(events).get(agent)?.prompt;
}

export function promptSizeP90(prompts: number[]): number | null {
  if (prompts.length === 0) {
    return null;
  }
  const sorted = [...prompts].sort((a, b) => a - b);
  return sorted[Math.ceil(0.9 * sorted.length) - 1] ?? null;
}

export function tierJoinsIn(
  events: LedgerEvent[],
  span: Span,
  tiers: string[],
) {
  const joins = mergedTierJoins(events, span);
  const launches = pricedLaunches(events);
  return {
    joined: joins.joined,
    unjoinable: joins.unjoinable,
    launches,
    figures: tierFiguresIn(events, span, tiers, launches, joins.numbers),
  };
}

function tierFiguresIn(
  events: LedgerEvent[],
  span: Span,
  tiers: string[],
  launches: PricedLaunch[],
  numbers: Map<string, number[]>,
): Map<string, TierFigureFields> {
  const reworked = reworkSendsIn(events, span);
  const splits = requestSplitIn(events, span);
  const firstRequests = firstRequestsByAgent(events);
  return new Map(
    tiers.map((tier): [string, TierFigureFields] => {
      const joined = numbers.get(tier) ?? [];
      const changes = joined.length;
      const rework = reworked.get(tier) ?? 0;
      const minutes = ownerMinutesIn(events, span, joined);
      const split = splits.get(tier) ?? { requests: 0, over100k: 0 };
      const prompts = launches.flatMap((l) => {
        const first =
          l.tier === tier && l.agent !== undefined
            ? firstRequests.get(l.agent)
            : undefined;
        return first !== undefined &&
          inWindow(span, l.at) &&
          inWindow(span, first.at)
          ? [first.prompt]
          : [];
      });
      return [
        tier,
        {
          rework,
          reworkPerMergedChange: changes === 0 ? null : round(rework / changes),
          ownerMinutes: round(minutes),
          ownerMinutesPerMergedChange:
            changes === 0 ? null : round(minutes / changes),
          requests: split.requests,
          over100kShare:
            split.requests === 0
              ? null
              : round(split.over100k / split.requests),
          firstPromptP50: median(prompts),
          firstPromptP90: promptSizeP90(prompts),
        },
      ];
    }),
  );
}
