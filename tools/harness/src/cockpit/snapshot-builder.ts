import {
  planBlockOf,
  type PlanBlock,
  type PlanBlockInput,
  type PlanBlockStep,
} from "./plan-block.js";
import {
  findBrokenRules,
  holdsTokenFragment,
  isLeftOutLink,
} from "./redaction.js";
import { checkSnapshot } from "./snapshot-check.js";
import { fixOfRule } from "./text-rules.js";
import type { MandateRow } from "./mandates.js";
import { UNDERCURRENT_SERVICE, type UptimeField } from "./uptime-publish.js";

export interface SnapshotInput {
  observedAt: string;
  plans: PlanBlockInput[];
  uptime?: { environment: string; field: UptimeField } | undefined;
  mandates?: MandateRow[] | undefined;
  onLeftOut?: ((notice: string) => void) | undefined;
}

export interface ServiceSnapshot {
  name: string;
  ideas: never[];
  features: never[];
  uptime: Record<string, UptimeField>;
}

export interface CockpitSnapshot {
  schemaVersion: 1;
  observedAt: string;
  generatedAt: string;
  services: ServiceSnapshot[];
  plans: PlanBlock[];
  changes: never[];
  mandates?: MandateRow[];
}

export function buildSnapshot(input: SnapshotInput): CockpitSnapshot {
  const services = input.plans.map(({ service }) => service);
  if (input.uptime !== undefined && !services.includes(UNDERCURRENT_SERVICE)) {
    throw new SnapshotRefusal(
      [],
      [
        `No plan names the service ${UNDERCURRENT_SERVICE}, so the uptime field has no service to sit in. Add the ${UNDERCURRENT_SERVICE} plan to tools/kore/src/config/service-plans.txt, then run the command again.`,
      ],
      new Map(),
    );
  }
  const snapshot: CockpitSnapshot = {
    schemaVersion: 1,
    observedAt: input.observedAt,
    generatedAt: input.observedAt,
    plans: input.plans.map((plan) =>
      withOwnLinks(withStepAliases(planBlockOf(plan)), input.onLeftOut),
    ),
    services: services.map((name) => ({
      name,
      ideas: [],
      features: [],
      uptime:
        name === UNDERCURRENT_SERVICE && input.uptime !== undefined
          ? { [input.uptime.environment]: input.uptime.field }
          : {},
    })),
    changes: [],
    ...(input.mandates === undefined ? {} : { mandates: input.mandates }),
  };
  const secrets = findBrokenRules(snapshot);
  if (secrets.size > 0) {
    throw new SnapshotRefusal([...secrets.keys()], [], secrets);
  }
  const problems = problemsOf(snapshot);
  if (problems.length > 0) {
    throw new SnapshotRefusal([], problems, new Map());
  }
  return snapshot;
}

export function brokenRuleLinesOf(
  brokenRules: ReadonlyMap<string, string[]>,
  notice: string,
): string[] {
  return [...brokenRules].flatMap(([path, rules]) =>
    rules.map(
      (rule) =>
        `refused: ${path} breaks the rule ${rule}. ${fixOfRule(rule)} ${notice}\n`,
    ),
  );
}

export class SnapshotRefusal extends Error {
  constructor(
    readonly secretPaths: string[],
    readonly schemaProblems: string[],
    readonly brokenRules: ReadonlyMap<string, string[]>,
  ) {
    super(
      secretPaths.length > 0
        ? `Secret-like values found at: ${secretPaths.join(", ")}`
        : `The cockpit snapshot does not pass the schema:\n${schemaProblems.join("\n")}`,
    );
  }
}

const TICKET_NUMBER = /\/(\d+)$/u;
const LINK_FIELDS = ["link", "proofLink"] as const;

function withOwnLinks(
  plan: PlanBlock,
  onLeftOut: SnapshotInput["onLeftOut"],
): PlanBlock {
  const steps = plan.steps.map((step) => {
    const kept = { ...step };
    for (const field of LINK_FIELDS) {
      const url = step[field];
      if (url !== null && isLeftOutLink(url) && !holdsTokenFragment(url)) {
        kept[field] = null;
        onLeftOut?.(
          `The snapshot leaves out a link that is not an allowed link of https://github.com/corekraft/kore/, the ${field} of the step "${step.title}" in ${plan.source.file}. The row shows its text without it. Link an issue or a pull request of corekraft/kore to show a link.\n`,
        );
      }
    }
    return kept;
  });
  return { ...plan, steps };
}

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
