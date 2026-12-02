import type { NodeBudget } from "./node-capacity.js";

export interface Amount {
  cpuMillis: number;
  memoryMiB: number;
}

export type Dimension = "cpu" | "memory";

export interface OverDimension {
  dimension: Dimension;
  requested: number;
  allowed: number;
}

export interface PlatformRequests {
  requests: Amount;
  missing: readonly string[];
}

export interface CapacityFitInput {
  quotas: readonly Amount[];
  budget: NodeBudget;
  committedFraction: number;
  platform?: PlatformRequests | undefined;
}

export type CapacityFit =
  | { status: "unjudged"; missing: readonly string[] }
  | { status: "over"; over: OverDimension[]; platformSubtracted: boolean }
  | { status: "fits"; platformSubtracted: boolean; headroom: Amount };

function allowance(
  allocatable: number,
  nodes: number,
  platformRequested: number,
  fraction: number,
): number {
  const remaining = Math.max(0, allocatable * nodes - platformRequested);
  return Math.floor(Number((remaining * fraction).toFixed(6)));
}

export function capacityFit(input: CapacityFitInput): CapacityFit {
  const { quotas, budget, committedFraction, platform } = input;
  const missing = [
    ...(budget.judged ? [] : budget.missing),
    ...(platform?.missing ?? []),
  ];
  if (!budget.judged || missing.length > 0) {
    return { status: "unjudged", missing };
  }
  const { nodes, perNode } = budget;
  const platformRequests = platform?.requests ?? { cpuMillis: 0, memoryMiB: 0 };
  const allowed: Amount = {
    cpuMillis: allowance(
      perNode.cpuMillis,
      nodes,
      platformRequests.cpuMillis,
      committedFraction,
    ),
    memoryMiB: allowance(
      perNode.memoryMiB,
      nodes,
      platformRequests.memoryMiB,
      committedFraction,
    ),
  };
  const requested: Amount = {
    cpuMillis: quotas.reduce((sum, amount) => sum + amount.cpuMillis, 0),
    memoryMiB: quotas.reduce((sum, amount) => sum + amount.memoryMiB, 0),
  };
  const platformSubtracted = platform !== undefined;
  const over: OverDimension[] = [];
  if (requested.cpuMillis > allowed.cpuMillis) {
    over.push({
      dimension: "cpu",
      requested: requested.cpuMillis,
      allowed: allowed.cpuMillis,
    });
  }
  if (requested.memoryMiB > allowed.memoryMiB) {
    over.push({
      dimension: "memory",
      requested: requested.memoryMiB,
      allowed: allowed.memoryMiB,
    });
  }
  if (over.length > 0) {
    return { status: "over", over, platformSubtracted };
  }
  return {
    status: "fits",
    platformSubtracted,
    headroom: {
      cpuMillis: allowed.cpuMillis - requested.cpuMillis,
      memoryMiB: allowed.memoryMiB - requested.memoryMiB,
    },
  };
}
