export interface LaneCheckResult {
  readonly lines: readonly string[];
  readonly passed: boolean;
}

export interface LaneCheckInput {
  readonly snapshotText: string;
  readonly names: readonly string[];
  readonly now: Date;
}

export class LaneCheckError extends Error {}

export function checkLanes(input: LaneCheckInput): LaneCheckResult;
