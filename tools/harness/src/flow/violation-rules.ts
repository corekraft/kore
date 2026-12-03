import type { LedgerEvent } from "../ledger/index.js";
import { verdictsOf } from "./review-heads.js";
import { inWindow, type Span } from "./scope.js";
import { linkedAgents, pricedLaunches, tierOfLinked } from "./writer-join.js";

export interface RuleCount {
  rule: string;
  count: number;
  share: number;
}

export interface TierViolations {
  failedVerdicts: number;
  unlabelled: number;
  citations: number;
  rules: RuleCount[];
}

export interface ViolationsByRule {
  tiers: Record<string, TierViolations>;
  unlinked: TierViolations;
}

export const NO_VIOLATIONS: ViolationsByRule = {
  tiers: {},
  unlinked: { failedVerdicts: 0, unlabelled: 0, citations: 0, rules: [] },
};

const round = (value: number) => Math.round(value * 10_000) / 10_000;

interface Failing {
  number: number;
  labels: string[];
}

function failingIn(events: LedgerEvent[], span: Span): Failing[] {
  const byHead = new Map<string, Failing>();
  for (const v of verdictsOf(events)) {
    if ((v.findings ?? 0) > 0 && inWindow(span, v.at)) {
      byHead.set(`${v.number}\0${v.head}`, {
        number: v.number,
        labels: [...new Set(v.rules)],
      });
    }
  }
  return [...byHead.values()];
}

function rowOf(failing: Failing[]): TierViolations {
  const counts = new Map<string, number>();
  for (const { labels } of failing) {
    for (const label of labels) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  const citations = [...counts.values()].reduce((sum, n) => sum + n, 0);
  return {
    failedVerdicts: failing.length,
    unlabelled: failing.filter((f) => f.labels.length === 0).length,
    citations,
    rules: [...counts]
      .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, "en"))
      .map(([rule, count]) => ({
        rule,
        count,
        share: round(count / citations),
      })),
  };
}

export function violationsByRuleIn(
  events: LedgerEvent[],
  span: Span,
  tiers: string[],
): ViolationsByRule {
  const launches = pricedLaunches(events);
  const agents = linkedAgents(events);
  const tierOf = (number: number): string | undefined => {
    const agent = agents.get(number);
    return agent === undefined ? undefined : tierOfLinked(launches, agent);
  };
  const failing = failingIn(events, span);
  return {
    tiers: Object.fromEntries(
      tiers.map((tier) => [
        tier,
        rowOf(failing.filter((f) => tierOf(f.number) === tier)),
      ]),
    ),
    unlinked: rowOf(failing.filter((f) => tierOf(f.number) === undefined)),
  };
}
