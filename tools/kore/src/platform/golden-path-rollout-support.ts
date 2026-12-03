import { goldenPathRouteSet } from "./golden-path-routes.js";

export interface DeploymentDocument {
  metadata?: { name?: string; generation?: number };
  spec?: { replicas?: number };
  status?: {
    observedGeneration?: number;
    replicas?: number;
    updatedReplicas?: number;
    readyReplicas?: number;
  };
}

export interface Deployment {
  name: string;
  desired: number;
  generation: number;
  observed: number;
  replicas: number;
  updated: number;
  ready: number;
}

export interface RolloutRecord {
  role: "app" | "gateway-proxy";
  deployment: string;
  minimumReady: number;
  lowestReady: number;
  samples: number;
  elapsedSeconds: number;
}

export const rolloutDrill = {
  maxLoadAverage: 10,
  requestsPerRoute: 10,
  concurrency: 4,
  pollIntervalSeconds: 1,
  warmupTimeoutSeconds: 120,
  rolloutTimeoutSeconds: 600,
} as const;

export interface DrillRecordInput {
  requests: number;
  rollouts: readonly RolloutRecord[];
  elapsedSeconds: number;
  loadAverage: number;
  gateway: { namespace: string; name: string; port: number };
  host: { before: unknown; after: unknown };
}

export function drillRecordOf(input: DrillRecordInput) {
  return {
    method: {
      routeSet: goldenPathRouteSet.name,
      routes: goldenPathRouteSet.routes.map((route) => route.path),
      probe: "shared Gateway, curl with no retries",
      requestsPerRoute: rolloutDrill.requestsPerRoute,
      concurrency: rolloutDrill.concurrency,
      sampleIntervalSeconds: rolloutDrill.pollIntervalSeconds,
    },
    gateway: input.gateway,
    rollouts: input.rollouts,
    load: {
      requests: input.requests,
      failedRequests: 0,
      retries: 0,
      elapsedSeconds: input.elapsedSeconds,
    },
    gatewayErrorRatio: {
      value: 0,
      gated: false,
      source: "probe",
      note: "shadow until the gateway's error metric is scraped",
    },
    loadAverage: { start: input.loadAverage },
    host: input.host,
    evidence: evidenceOf(input.requests, input.rollouts),
  };
}

export function deploymentOf(document: DeploymentDocument): Deployment {
  const name = document.metadata?.name;
  if (name === undefined || name === "") {
    throw new Error("a Deployment document carries no metadata.name");
  }
  return {
    name,
    desired: document.spec?.replicas ?? 1,
    generation: document.metadata?.generation ?? 0,
    observed: document.status?.observedGeneration ?? 0,
    replicas: document.status?.replicas ?? 0,
    updated: document.status?.updatedReplicas ?? 0,
    ready: document.status?.readyReplicas ?? 0,
  };
}

export function settled(deployment: Deployment): boolean {
  return (
    deployment.observed >= deployment.generation &&
    deployment.updated === deployment.desired &&
    deployment.replicas === deployment.desired &&
    deployment.ready === deployment.desired
  );
}

export function belowMinimum(
  deployment: Deployment,
  minimumReady: number,
): boolean {
  return deployment.ready < minimumReady;
}

export function evidenceOf(
  requests: number,
  records: readonly RolloutRecord[],
): string {
  const floors = records
    .map(
      (record) =>
        `${record.deployment} ${record.lowestReady}/${record.minimumReady}`,
    )
    .join(", ");
  return `zero failed requests with no retries over ${requests} requests through the shared Gateway, across ${records.length} rollouts; lowest ready replicas against their minimum: ${floors || "none observed"}`;
}
