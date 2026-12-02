import type { CeilingShares } from "./cost-waiting-shares-types.js";
import type { PriceTable } from "./writer-dollars.js";

export const AGENT_ROLES = [
  "writer",
  "reviewer",
  "judge",
  "verifier",
  "reader",
  "judgment",
  "advisor",
] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];
export type AgentRow = AgentRole | "orchestrate" | "other";

export interface Summary {
  total: number;
  median: number | null;
  p90: number | null;
}

export interface UnpricedFigure {
  status: "insufficient prices";
  models: string[];
}

export type AgentFigure =
  | {
      status: "measured";
      sessions: number;
      dollars: Summary;
      tokens: Summary;
      activeSeconds: Summary;
      waitingSeconds: Summary;
    }
  | { status: "insufficient"; sessions: number; needed: number }
  | UnpricedFigure;

export interface IdeaFigure {
  idea: string;
  dollars: number | null;
  unpricedModels?: string[];
  tokens: number;
  leadTimeSeconds: number | null;
  outcome: "closed" | null;
}

export interface MergedChangeFigure {
  number: number;
  joined: boolean;
  dollars: number | null;
  tokens: number | null;
  launchToMergeSeconds: number | null;
  waitSeconds: number | null;
}

export interface MergedChanges {
  changes: MergedChangeFigure[];
  status: "measured" | "insufficient" | "insufficient prices";
  joined: number;
  needed: number;
  models?: string[];
  dollars?: Summary;
  tokens?: Summary;
}

export interface WritingBucket {
  sessions: number;
  tokens: number;
  dollars: number | null;
  unpricedModels?: string[];
}

export type AttributedShare =
  | { status: "measured"; share: number; sessions: number }
  | { status: "insufficient"; sessions: number; needed: number };

export interface Writing {
  attributed: WritingBucket;
  noIdea: WritingBucket;
  noPullRequest: WritingBucket;
  unjoinable: number;
  share: AttributedShare;
}

export interface CostWaitingOptions {
  prices: PriceTable;
  minimum: number;
  weeklyTokenCeiling?: number | undefined;
  asOf?: Date | undefined;
}

export interface CostWaiting {
  agents: Record<AgentRow, AgentFigure>;
  ceilingShares: CeilingShares;
  ideas: IdeaFigure[];
  mergedChanges: MergedChanges;
  writing: Writing;
}
