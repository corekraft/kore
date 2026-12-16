import {
  planBlockOf,
  type PlanBlock,
  type PlanBlockInput,
} from "./plan-block.js";
import { checkSnapshot } from "./snapshot-check.js";

export interface SnapshotInput {
  observedAt: string;
  plans: PlanBlockInput[];
}

export interface ServiceSnapshot {
  name: string;
  ideas: never[];
  features: never[];
  uptime: Record<string, never>;
}

export interface CockpitSnapshot {
  schemaVersion: 1;
  observedAt: string;
  generatedAt: string;
  services: ServiceSnapshot[];
  plans: PlanBlock[];
  changes: never[];
}

export function buildSnapshot(input: SnapshotInput): CockpitSnapshot {
  const snapshot: CockpitSnapshot = {
    schemaVersion: 1,
    observedAt: input.observedAt,
    generatedAt: input.observedAt,
    services: input.plans.map(({ service }) => ({
      name: service,
      ideas: [],
      features: [],
      uptime: {},
    })),
    plans: input.plans.map((plan) => planBlockOf(plan)),
    changes: [],
  };
  if (!isCockpitSnapshot(snapshot)) {
    throw new Error(
      `The cockpit snapshot does not pass the schema:\n${problemsOf(snapshot).join("\n")}`,
    );
  }
  return snapshot;
}

export function isCockpitSnapshot(value: unknown): value is CockpitSnapshot {
  return problemsOf(value).length === 0;
}

function problemsOf(value: unknown): string[] {
  if (typeof value !== "object" || value === null) {
    return [
      "The value is not an object. A snapshot is a JSON object with the six top-level fields.",
    ];
  }
  return checkSnapshot(JSON.stringify(value));
}
