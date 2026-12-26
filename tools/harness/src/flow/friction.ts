import { KINDS, type LedgerEvent } from "../ledger/index.js";
import {
  closedIdeas,
  DEFAULT_MAX_INCREASE,
  DEFAULT_TRAILING_IDEAS,
  trailingMetric,
  type CostMetric,
} from "./cost.js";
import { followUpMetrics, type FollowUpMetrics } from "./follow-ups.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export {
  qualifierWarnings,
  type QualifierWarnings,
} from "./qualifier-warnings.js";

export interface FrictionSource {
  kind: "hook rule" | "command" | "pane";
  source: string;
  events: number;
}

export interface Friction {
  total: number;
  sources: FrictionSource[];
  unknownKinds: number;
}

export interface ReworkMetrics extends FollowUpMetrics {
  trailingIdeas: number;
  escalationsPerIdea: CostMetric;
  sendBacksPerIdea: CostMetric;
  frictionPerIdea: CostMetric;
}

const KNOWN = new Set<string>(KINDS);

function sourceOf(
  e: LedgerEvent,
): Pick<FrictionSource, "kind" | "source"> | undefined {
  switch (e.kind) {
    case "guard.block":
    case "guard.audit":
      return { kind: "hook rule", source: e.label ?? "unknown" };
    case "kore.retry":
      return { kind: "command", source: e.label ?? "unknown" };
    case "pane.interrupted":
      return { kind: "pane", source: e.pane ?? e.session ?? "unknown" };
    default:
      return undefined;
  }
}

export function friction(events: LedgerEvent[], window: Span): Friction {
  const counts = new Map<string, FrictionSource>();
  let unknownKinds = 0;
  for (const e of events) {
    if (!KNOWN.has(e.kind)) {
      unknownKinds += 1;
      continue;
    }
    const found = sourceOf(e);
    if (found === undefined || !inWindow(window, time(e))) {
      continue;
    }
    const key = `${found.kind}\0${found.source}`;
    const seen = counts.get(key) ?? { ...found, events: 0 };
    seen.events += 1;
    counts.set(key, seen);
  }
  const sources = [...counts.values()].sort(
    (a, b) => b.events - a.events || a.source.localeCompare(b.source),
  );
  return {
    total: sources.reduce((sum, s) => sum + s.events, 0),
    sources,
    unknownKinds,
  };
}

const JUDGE_OWN_AUDIT_RULES = [
  "judge-upstream-gate",
  "judge-app-flag-refusals",
];

const isJudgeOwnAudit = (e: LedgerEvent): boolean =>
  e.kind === "guard.audit" && JUDGE_OWN_AUDIT_RULES.includes(e.label ?? "");

const countOf = (own: LedgerEvent[], isKind: (e: LedgerEvent) => boolean) =>
  own.filter(isKind).length;

export function reworkMetrics(
  byIdea: Map<string, LedgerEvent[]>,
  window: Span,
  trailingIdeas = DEFAULT_TRAILING_IDEAS,
  maxIncrease = DEFAULT_MAX_INCREASE,
): ReworkMetrics {
  const closed = closedIdeas(byIdea, window);
  const per = (isKind: (e: LedgerEvent) => boolean) =>
    trailingMetric(
      closed.map(({ idea, own }) => ({ idea, value: countOf(own, isKind) })),
      trailingIdeas,
      { maxIncrease },
    );
  return {
    trailingIdeas,
    escalationsPerIdea: per((e) => e.kind === "escalation"),
    sendBacksPerIdea: per((e) => e.kind === "send-back"),
    frictionPerIdea: per(
      (e) => sourceOf(e) !== undefined && !isJudgeOwnAudit(e),
    ),
    ...followUpMetrics(byIdea, window, trailingIdeas, maxIncrease),
  };
}
