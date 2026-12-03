import type { AgentRow } from "./cost-waiting-types.js";

export const RATE_LABEL = "of the weekly ceiling";
export const SIZE_LABEL = "of one week's ceiling";

export const RATE_DAYS = 7;

export type ShareValue = number | "not set";

export type ShareReading = { label: string } & (
  | {
      status: "measured";
      share: ShareValue;
      spanSeconds?: number | null;
      basis?: string;
    }
  | { status: "insufficient"; units: number; needed: number }
  | { status: "insufficient weights"; models: string[] }
);

export type LevelShare = { label: string; units: number; needed: number } & (
  | {
      status: "measured";
      total: ShareValue;
      median: ShareValue | null;
      p90: ShareValue | null;
    }
  | { status: "insufficient" }
  | { status: "insufficient weights"; models: string[] }
);

export type AgentShares = LevelShare & {
  days: number;
  rows: Record<AgentRow, ShareReading>;
};

export type MergedChangeShares = LevelShare & {
  rows: { number: number; share: ShareReading | null }[];
};

export type IdeaShares = LevelShare & {
  rows: { idea: string; share: ShareReading }[];
};

export interface CeilingShares {
  ceiling: number | "not set";
  agents: AgentShares;
  mergedChanges: MergedChangeShares;
  ideas: IdeaShares;
}
