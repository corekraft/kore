import { buildReport, type FlowReport } from "./report.js";

const NOT_METRICS = new Set([
  "version",
  "asOf",
  "scope",
  "minCompletedIdeas",
  "bottleneck",
  "terminal",
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function walk(value: unknown, prefix: string, found: string[]): void {
  for (const [key, child] of Object.entries(value as object)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (prefix === "" && NOT_METRICS.has(key)) {
      continue;
    }
    if (typeof child === "number" || child === null) {
      found.push(path);
    } else if (isRecord(child)) {
      if (typeof child["status"] === "string") {
        found.push(path);
      } else {
        walk(child, path, found);
      }
    }
  }
}

export function metricPaths(report: FlowReport): string[] {
  const found: string[] = [];
  walk(report, "", found);
  return found;
}

export const GUARD_METRICS: readonly string[] = [
  "metrics.tokensPerIdea",
  "tokensPerMergedChange.current",
  "rework.sendBacksPerIdea",
  "sendBacksPerMergedChange.current",
  "friction.total",
  "rework.frictionPerIdea",
  "outcomes.ownerMinutes.perMerged",
  "leadTime.medianSeconds",
  "leadTimePerMergedChange.current",
];

export const proofActivationMetric = (environment: string): string =>
  `proofActivation.${environment}.seconds`;

const NAMED_PROOF_ACTIVATION_ENVIRONMENTS = ["vps"];

export function flowMetricNames(): string[] {
  return [
    ...metricPaths(
      buildReport([], {
        asOf: new Date("2026-01-01T00:00:00.000Z"),
        minCompletedIdeas: 1,
      }),
    ),
    ...NAMED_PROOF_ACTIVATION_ENVIRONMENTS.map(proofActivationMetric),
  ];
}
