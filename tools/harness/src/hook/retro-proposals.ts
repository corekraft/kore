import { DEFAULT_RETRO_HISTORY } from "../flow/index.js";

export const MIN_DAYS = DEFAULT_RETRO_HISTORY.minDays;
export const MIN_SESSIONS = DEFAULT_RETRO_HISTORY.minSessions;
export const EVIDENCE = { minDays: MIN_DAYS, minSessions: MIN_SESSIONS };

const HARNESS = "node skills/bin/harness.mjs";

export interface History {
  minDays: number;
  minSessions: number;
  days: number;
  sessions: number;
  sufficient: boolean;
}

export interface Proposal {
  kind: "unused-skill" | "unused-agent" | "promotable-rule";
  subject: string;
  command: string;
}

export interface ProposalInput {
  sessions: number;
  days: number;
  minDays: number;
  minSessions: number;
  skills: readonly string[];
  agents: readonly string[];
  promotable: readonly string[];
}

export function unusedAgents(
  known: readonly string[],
  launched: readonly string[],
): string[] {
  return known.filter((name) => !launched.includes(name)).sort();
}

function removal(
  noun: "skill" | "agent",
  name: string,
  minDays: number,
): string {
  return `${HARNESS} idea new --kind harness --title "Remove the unused ${noun} ${name}" --hypothesis "If the ${noun} ${name} is removed, the harness carries one less thing to maintain and no session misses it" --expected-outcome "No session ${noun === "skill" ? "loads" : "launches"} ${name} before or after; tokens per idea fall slightly" --measurement "metrics.tokensPerIdea in harness flow report, trailing window" --safety-pattern no-behaviour-change --metric metrics.tokensPerIdea --direction down --window ${minDays}d`;
}

export function proposalsFor(input: ProposalInput): {
  history: History;
  proposals: Proposal[];
} {
  const history: History = {
    minDays: input.minDays,
    minSessions: input.minSessions,
    days: input.days,
    sessions: input.sessions,
    sufficient:
      input.days >= input.minDays || input.sessions >= input.minSessions,
  };
  const proposals: Proposal[] = [];
  if (history.sufficient) {
    for (const name of input.skills) {
      proposals.push({
        kind: "unused-skill",
        subject: name,
        command: removal("skill", name, input.minDays),
      });
    }
    for (const name of input.agents) {
      proposals.push({
        kind: "unused-agent",
        subject: name,
        command: removal("agent", name, input.minDays),
      });
    }
  }
  for (const rule of input.promotable) {
    proposals.push({
      kind: "promotable-rule",
      subject: rule,
      command: `${HARNESS} guardrail request ${rule} --to enforce --idea <idea> --scan <retro-scan.json> --false-positives 0`,
    });
  }
  return { history, proposals };
}
