import type { LedgerEvent } from "../ledger/index.js";
import type { FollowUp, UpstreamPorts } from "./retro-audit-upstream.js";
import type { PrState } from "./retro-audit-window.js";

export const RULE = "judge-upstream-gate";
export const DAY = 86_400_000;
export const MERGED = Date.parse("2026-01-10T00:00:00.000Z");
export const NOW = MERGED + 15 * DAY;
export const iso = (ms: number) => new Date(ms).toISOString();

export function wouldPass(
  pr: number,
  at: number,
  head = "abc1234",
  kind: "guard.audit" | "guard.pass" = "guard.audit",
): LedgerEvent {
  const prefix = kind === "guard.audit" ? "audit" : "pass";
  return {
    kind,
    label: RULE,
    id: `judge.${prefix}:${pr}:${head}:${RULE}`,
    occurredAt: iso(at),
  } as LedgerEvent;
}

export function sendBack(pr: number, at: number): LedgerEvent {
  return {
    kind: "send-back",
    number: pr,
    label: "feature-flagged:fail",
    occurredAt: iso(at),
  } as LedgerEvent;
}

export const merged = (at: number): PrState => ({
  state: "MERGED",
  mergedAt: iso(at),
  headRefOid: "abc1234",
});

export const fix = (at: number, pr: number, title = "fix(harness): undo") => ({
  mergedAt: iso(at),
  title,
  body: `Fixes #${pr}`,
});

export function portsOf(
  states: Record<number, PrState | undefined>,
  followUps: Record<number, FollowUp[] | undefined> = {},
  now = NOW,
): UpstreamPorts {
  return {
    readPr: (pr) => Promise.resolve(states[pr]),
    readFollowUps: (pr) => Promise.resolve(followUps[pr]),
    now,
  };
}

export function sampleOf(count: number): {
  events: LedgerEvent[];
  states: Record<number, PrState>;
  followUps: Record<number, FollowUp[] | undefined>;
} {
  const numbers = Array.from({ length: count }, (_, i) => 100 + i);
  return {
    events: numbers.map((pr) => wouldPass(pr, MERGED - DAY)),
    states: Object.fromEntries(numbers.map((pr) => [pr, merged(MERGED)])),
    followUps: Object.fromEntries(numbers.map((pr) => [pr, []])),
  };
}
