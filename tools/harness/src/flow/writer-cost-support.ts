import type { Kind, LedgerEvent } from "../ledger/index.js";

export const WINDOW: [number, number] = [1000, 2000];
export const ASOF = new Date(10_000);
export const OPTIONS = { trailingDays: 7, minMergedChanges: 5, asOf: ASOF };

export const HAIKU = "claude-haiku-5-5";
export const SONNET = "claude-sonnet-5-5";

export const RELAUNCH_LIMIT =
  "A relaunch on a new session with no idea stamp cannot be joined to the first launch: its merged change takes the relaunch's tier, not the first launch's.";

export function event(
  ms: number,
  kind: Kind,
  extra: Partial<LedgerEvent> = {},
): LedgerEvent {
  return {
    schema: 1,
    id: String(ms),
    source: "herdr",
    kind,
    occurredAt: new Date(ms).toISOString(),
    recordedAt: new Date(ms).toISOString(),
    ...extra,
  } satisfies LedgerEvent;
}

export const launch = (ms: number, agent: string, pane: string, tier: string) =>
  event(ms, "session.launch", { agent, pane, role: "writer", tier });

export const ideaLaunch = (
  ms: number,
  agent: string,
  pane: string,
  tier: string,
  idea: string,
) => event(ms, "session.launch", { agent, pane, role: "writer", tier, idea });

export const writerUsage = (
  ms: number,
  agent: string,
  pane: string,
  tokens: number,
) => event(ms, "token.usage", { agent, pane, tokens, source: "claude" });

export const linked = (ms: number, number: number, agent: string) =>
  event(ms, "pr.linked", { number, session: agent, agent });

export const mergedAt = (...times: number[]) =>
  times.map((ms, i) => event(ms, "pr.merged", { number: 100 + i }));

export const ZERO_TIER = {
  sessions: 0,
  weightedTokens: 0,
  perMergedChangeByTier: null,
  mergedChanges: 0,
  followUpsPerSession: null,
  finished: 0,
  blocked: 0,
  blockedShare: null,
  perMergedChangeDollars: null,
  rework: 0,
  reworkPerMergedChange: null,
  ownerMinutes: 0,
  ownerMinutesPerMergedChange: null,
  requests: 0,
  over100kShare: null,
  firstPromptP50: null,
  firstPromptP90: null,
};

export const ZERO_TIERS = {
  "claude-fable-5-2": ZERO_TIER,
  "claude-opus-5-5": ZERO_TIER,
  "claude-sonnet-5-6": ZERO_TIER,
  "claude-sonnet-5-5": ZERO_TIER,
  "claude-haiku-5-5": ZERO_TIER,
};

export const NO_ORCHESTRATE = {
  weightedTokens: 0,
  model: "claude-opus-5-5",
  basis: "none",
  recordedModels: [],
  assumedTokens: 0,
  dollars: 0,
  dollarsPerMergedChange: 0,
};

export const ZERO_DOLLARS = {
  writer: 0,
  reviewer: 0,
  judge: 0,
  orchestrate: 0,
  allIn: 0,
  median: 0,
};

export const NO_JUDGE = { dollars: 0, dollarsPerMergedChange: 0 };
