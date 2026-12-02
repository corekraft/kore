import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export const DEFAULT_TRAILING_IDEAS = 5;
export const DEFAULT_MAX_INCREASE = 0.25;
export const DEFAULT_MIN_MERGED_CHANGES = 5;
export const DEFAULT_MIN_CATEGORISED_SEND_BACKS = 20;

export interface Threshold {
  maxIncrease: number;
}

export interface CostOptions {
  trailingIdeas: number;
  minMergedChanges: number;
  minCategorisedSendBacks: number;
  tokensPerIdea: Threshold;
  sessionsPerIdea: Threshold;
}

export const DEFAULT_COST: CostOptions = {
  trailingIdeas: DEFAULT_TRAILING_IDEAS,
  minMergedChanges: DEFAULT_MIN_MERGED_CHANGES,
  minCategorisedSendBacks: DEFAULT_MIN_CATEGORISED_SEND_BACKS,
  tokensPerIdea: { maxIncrease: DEFAULT_MAX_INCREASE },
  sessionsPerIdea: { maxIncrease: DEFAULT_MAX_INCREASE },
};

export type CostMetric =
  | {
      status: "ok";
      currentIdea: string;
      current: number;
      trailingAverage: number;
      maxIncrease: number;
      worsened: boolean;
    }
  | { status: "insufficient history"; closedIdeas: number; needed: number };

export interface CostMetrics {
  trailingIdeas: number;
  tokensPerIdea: CostMetric;
  sessionsPerIdea: CostMetric;
}

function costOf(own: LedgerEvent[]) {
  const latest = new Map<string, { at: number; tokens: number }>();
  let sessions = 0;
  for (const event of own) {
    if (event.kind === "session.launch") {
      sessions += 1;
    } else if (event.kind === "token.usage" && event.tokens !== undefined) {
      const key = event.session ?? event.pane ?? event.id;
      const seen = latest.get(key);
      if (seen === undefined || time(event) >= seen.at) {
        latest.set(key, { at: time(event), tokens: event.tokens });
      }
    }
  }
  const measured = latest.size > 0;
  const tokens = [...latest.values()].reduce((sum, v) => sum + v.tokens, 0);
  return { tokens, measured, sessions };
}

export function trailingMetric(
  values: { idea: string; value: number }[],
  trailing: number,
  { maxIncrease }: Threshold,
): CostMetric {
  if (values.length < trailing + 1) {
    return {
      status: "insufficient history",
      closedIdeas: values.length,
      needed: trailing + 1,
    };
  }
  const current = values[values.length - 1] as (typeof values)[number];
  const before = values.slice(-(trailing + 1), -1);
  const trailingAverage =
    before.reduce((sum, v) => sum + v.value, 0) / before.length;
  return {
    status: "ok",
    currentIdea: current.idea,
    current: current.value,
    trailingAverage,
    maxIncrease,
    worsened: current.value > trailingAverage * (1 + maxIncrease),
  };
}

export function closedIdeas(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
): { idea: string; at: number; own: LedgerEvent[] }[] {
  const closed: { idea: string; at: number; own: LedgerEvent[] }[] = [];
  for (const [idea, own] of byIdea) {
    const at = own
      .filter((e) => e.kind === "issue.closed")
      .map(time)
      .sort((a, b) => a - b)[0];
    if (at !== undefined && inWindow(window, at)) {
      closed.push({ idea, at, own });
    }
  }
  return closed.sort(
    (a, b) =>
      a.at - b.at || a.idea.localeCompare(b.idea, undefined, { numeric: true }),
  );
}

export function costMetrics(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  options: CostOptions,
): CostMetrics {
  const closed = closedIdeas(byIdea, window).map(({ idea, at, own }) => ({
    idea,
    at,
    ...costOf(own),
  }));
  const { trailingIdeas } = options;
  return {
    trailingIdeas,
    tokensPerIdea: trailingMetric(
      closed
        .filter((c) => c.measured)
        .map((c) => ({ idea: c.idea, value: c.tokens })),
      trailingIdeas,
      options.tokensPerIdea,
    ),
    sessionsPerIdea: trailingMetric(
      closed.map((c) => ({ idea: c.idea, value: c.sessions })),
      trailingIdeas,
      options.sessionsPerIdea,
    ),
  };
}
