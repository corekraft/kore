import {
  planBlockOf,
  type PlanBlock,
  type PlanBlockInput,
  type PlanBlockStep,
} from "./plan-block.js";
import { findSecrets } from "./redaction.js";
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
    plans: input.plans.map((plan) => withStepAliases(planBlockOf(plan))),
    services: input.plans.map(({ service }) => ({
      name: service,
      ideas: [],
      features: [],
      uptime: {},
    })),
    changes: [],
  };
  const secrets = findSecrets(snapshot);
  if (secrets.length > 0) {
    throw new SnapshotRefusal(secrets, []);
  }
  const problems = problemsOf(snapshot);
  if (problems.length > 0) {
    throw new SnapshotRefusal([], problems);
  }
  return snapshot;
}

export class SnapshotRefusal extends Error {
  constructor(
    readonly secretPaths: string[],
    readonly schemaProblems: string[],
  ) {
    super(
      secretPaths.length > 0
        ? `Secret-like values found at: ${secretPaths.join(", ")}`
        : `The cockpit snapshot does not pass the schema:\n${schemaProblems.join("\n")}`,
    );
  }
}

const TICKET_NUMBER = /\/(\d+)$/u;

function withStepAliases(plan: PlanBlock): PlanBlock {
  return {
    ...plan,
    steps: plan.steps.map((step) => ({ ...step, alias: aliasOf(step) })),
  };
}

function aliasOf(step: PlanBlockStep): string {
  const ticket = step.link ?? step.proofLink;
  const number = ticket === null ? null : TICKET_NUMBER.exec(ticket)?.[1];
  return number ?? step.title;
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
