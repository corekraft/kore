import type { FlowReport } from "../flow/index.js";
import { shareLines } from "./flow-lines-shares.js";
import { writingLines } from "./flow-lines-writing.js";

type Cost = FlowReport["costWaiting"];
type Agent = Cost["agents"][keyof Cost["agents"]];

const money = (value: number) => `$${value}`;
const seconds = (value: number) => `${Math.round(value)}s`;

const spread = (
  median: number | null,
  p90: number | null,
  fmt: (n: number) => string,
) =>
  median === null || p90 === null
    ? "none"
    : `median ${fmt(median)}, p90 ${fmt(p90)}`;

function agentLine(name: string, figure: Agent): string {
  if (figure.status === "insufficient prices") {
    return `${name} not read: no price for ${figure.models.join(", ")}`;
  }
  if (figure.status === "insufficient") {
    return `${name} not read: ${figure.sessions} session(s), ${figure.needed} needed`;
  }
  return [
    `${name}: ${figure.sessions} session(s)`,
    `dollars ${money(figure.dollars.total)} (${spread(figure.dollars.median, figure.dollars.p90, money)})`,
    `tokens ${figure.tokens.total} (${spread(figure.tokens.median, figure.tokens.p90, String)})`,
    `active ${spread(figure.activeSeconds.median, figure.activeSeconds.p90, seconds)}`,
    `waiting ${spread(figure.waitingSeconds.median, figure.waitingSeconds.p90, seconds)}`,
  ].join("; ");
}

function agentLines(cost: Cost): string[] {
  return Object.entries(cost.agents).map(([name, figure]) =>
    agentLine(name, figure),
  );
}

function mergedLine(cost: Cost): string {
  const merged = cost.mergedChanges;
  if (merged.status === "insufficient prices") {
    return `Merged changes: insufficient prices (${(merged.models ?? []).join(", ")})`;
  }
  if (merged.status === "insufficient") {
    return `Merged changes: not read, ${merged.joined} joined (${merged.needed} needed)`;
  }
  return `Merged changes: ${merged.joined} joined; all-in dollars (${spread(merged.dollars?.median ?? null, merged.dollars?.p90 ?? null, money)}); tokens (${spread(merged.tokens?.median ?? null, merged.tokens?.p90 ?? null, String)})`;
}

function ideaLines(cost: Cost): string[] {
  return cost.ideas.map(
    (idea) =>
      `Idea ${idea.idea}: ${idea.dollars === null ? `insufficient prices (${(idea.unpricedModels ?? []).join(", ")})` : money(idea.dollars)}, ${idea.tokens} tokens, ${idea.outcome ?? "open"}${idea.leadTimeSeconds === null ? "" : `, lead ${Math.round(idea.leadTimeSeconds)}s`}`,
  );
}

export function costWaitingLines(cost: Cost): string[] {
  return [
    "Token cost beside waiting time (#1019):",
    ...agentLines(cost).map((line) => `  ${line}`),
    `  ${mergedLine(cost)}`,
    ...writingLines(cost.writing).map((line) => `  ${line}`),
    ...ideaLines(cost).map((line) => `  ${line}`),
    ...shareLines(cost.ceilingShares).map((line) => `  ${line}`),
  ];
}
