import { CommandError } from "../runtime/index.js";

export const k3sRestartDrill = {
  unit: "k3s",
  requiredContext: "kore-vps",
  apiTimeoutSeconds: 600,
  holdSeconds: 30,
  sampleIntervalSeconds: 1,
} as const;

export function restartRefusalOf(kubeContext: string): string | undefined {
  if (kubeContext === k3sRestartDrill.requiredContext) {
    return undefined;
  }
  return `the k3s restart drill runs only on context ${k3sRestartDrill.requiredContext}, not "${kubeContext}"; set the drill's environment to vps so it restarts only the kore-vps node`;
}

export function isUnansweredRead(error: unknown): boolean {
  return error instanceof CommandError;
}

export interface PodListDocument {
  items?: {
    metadata?: { name?: string; namespace?: string; uid?: string };
    status?: {
      phase?: string;
      containerStatuses?: { restartCount?: number }[];
    };
  }[];
}

export interface PodState {
  namespace: string;
  name: string;
  uid: string;
  phase: string;
  restarts: number;
}

export function podsOf(document: PodListDocument): PodState[] {
  return (document.items ?? []).map((item) => {
    const name = item.metadata?.name;
    if (name === undefined || name === "") {
      throw new Error("a Pod document carries no metadata.name");
    }
    return {
      namespace: item.metadata?.namespace ?? "",
      name,
      uid: item.metadata?.uid ?? "",
      phase: item.status?.phase ?? "Unknown",
      restarts: (item.status?.containerStatuses ?? []).reduce(
        (total, status) => total + (status.restartCount ?? 0),
        0,
      ),
    };
  });
}

const podName = (pod: PodState): string => `${pod.namespace}/${pod.name}`;

export function podsKept(before: PodState[], after: PodState[]): string[] {
  const violations: string[] = [];
  for (const pod of before.filter(
    (candidate) => candidate.phase === "Running",
  )) {
    const now = after.find((candidate) => candidate.uid === pod.uid);
    if (now === undefined) {
      violations.push(
        `${podName(pod)} was replaced or evicted (uid ${pod.uid} is gone)`,
      );
      continue;
    }
    if (now.phase !== "Running") {
      violations.push(`${podName(pod)} is ${now.phase}, not Running`);
    }
    if (now.restarts > pod.restarts) {
      violations.push(
        `${podName(pod)} restarted its containers (restarts ${pod.restarts} -> ${now.restarts})`,
      );
    }
  }
  return violations;
}

export interface NodeListDocument {
  items?: {
    metadata?: { name?: string; uid?: string };
    spec?: { unschedulable?: boolean };
  }[];
}

export interface NodeState {
  name: string;
  uid: string;
  unschedulable: boolean;
}

export function nodesOf(document: NodeListDocument): NodeState[] {
  return (document.items ?? []).map((item) => {
    const name = item.metadata?.name;
    if (name === undefined || name === "") {
      throw new Error("a Node document carries no metadata.name");
    }
    return {
      name,
      uid: item.metadata?.uid ?? "",
      unschedulable: item.spec?.unschedulable === true,
    };
  });
}

export function nodesKept(before: NodeState[], after: NodeState[]): string[] {
  const violations: string[] = [];
  for (const node of before) {
    const now = after.find((candidate) => candidate.name === node.name);
    if (now === undefined) {
      violations.push(`node ${node.name} is gone after the restart`);
      continue;
    }
    if (now.uid !== node.uid) {
      violations.push(
        `node ${node.name} was replaced (uid ${node.uid} -> ${now.uid})`,
      );
    }
    if (now.unschedulable) {
      violations.push(
        `node ${node.name} is unschedulable: it was cordoned, as a drain leaves it`,
      );
    }
  }
  return violations;
}

export interface ReadySample {
  seconds: number;
  answered: boolean;
  ready: Readonly<Record<string, number>>;
}

export interface DeploymentFloor {
  deployment: string;
  minimumReady: number;
  lowestReady: number | null;
  answeredSamples: number;
}

export interface ReadyVerdict {
  deployments: DeploymentFloor[];
  unansweredSamples: number;
  longestUnansweredRun: number;
  longestUnansweredSeconds: number;
  dips: string[];
}

function floorOf(
  samples: readonly ReadySample[],
  deployment: string,
  minimumReady: number,
): { floor: DeploymentFloor; dips: string[] } {
  const reads = samples.flatMap((sample) => {
    const ready = sample.answered ? sample.ready[deployment] : undefined;
    return ready === undefined ? [] : [{ seconds: sample.seconds, ready }];
  });
  const dips = reads
    .filter((read) => read.ready < minimumReady)
    .map(
      (read) =>
        `${deployment} had ${read.ready} ready replicas at ${read.seconds}s, below its minimum of ${minimumReady}`,
    );
  if (reads.length === 0) {
    dips.push(
      `${deployment} was never read by an answered sample, so its ready count is unknown`,
    );
  }
  return {
    floor: {
      deployment,
      minimumReady,
      lowestReady:
        reads.length === 0
          ? null
          : Math.min(...reads.map((read) => read.ready)),
      answeredSamples: reads.length,
    },
    dips,
  };
}

function outageOf(samples: readonly ReadySample[]) {
  let unansweredSamples = 0;
  let longestUnansweredRun = 0;
  let longestUnansweredSeconds = 0;
  let run = 0;
  let runStart = 0;
  let last = 0;
  for (const sample of samples) {
    last = sample.seconds;
    if (sample.answered) {
      if (run > 0) {
        longestUnansweredSeconds = Math.max(
          longestUnansweredSeconds,
          sample.seconds - runStart,
        );
      }
      run = 0;
      continue;
    }
    if (run === 0) {
      runStart = sample.seconds;
    }
    unansweredSamples += 1;
    run += 1;
    longestUnansweredRun = Math.max(longestUnansweredRun, run);
  }
  if (run > 0) {
    longestUnansweredSeconds = Math.max(
      longestUnansweredSeconds,
      last + k3sRestartDrill.sampleIntervalSeconds - runStart,
    );
  }
  return {
    unansweredSamples,
    longestUnansweredRun,
    longestUnansweredSeconds,
  };
}

export function readyVerdict(
  samples: readonly ReadySample[],
  minimums: Readonly<Record<string, number>>,
): ReadyVerdict {
  const floors = Object.entries(minimums).map(([deployment, minimumReady]) =>
    floorOf(samples, deployment, minimumReady),
  );
  return {
    deployments: floors.map((entry) => entry.floor),
    ...outageOf(samples),
    dips: floors.flatMap((entry) => entry.dips),
  };
}

export interface RestartJudgement {
  probeFailure?: string | undefined;
  verdict: ReadyVerdict;
  pods: string[];
  nodes: string[];
}

export function judgeRestart(judgement: RestartJudgement): string[] {
  return [
    ...(judgement.probeFailure === undefined
      ? []
      : [`a request failed during the k3s restart: ${judgement.probeFailure}`]),
    ...judgement.verdict.dips,
    ...judgement.pods,
    ...judgement.nodes,
  ];
}

export interface RestartRecordInput {
  requests: number;
  elapsedSeconds: number;
  loadAverage: number;
  gateway: { namespace: string; name: string; port: number };
  restart: { via: "ssh"; host: string; unit: string };
  verdict: ReadyVerdict;
  apiReturnedSeconds: number;
  pods: { before: PodState[]; after: PodState[] };
  nodes: { before: NodeState[]; after: NodeState[] };
  host: { before: unknown; after: unknown };
}

export function k3sRestartRecordOf(input: RestartRecordInput) {
  const checked = input.pods.before.filter((pod) => pod.phase === "Running");
  const nodes = input.nodes.before.map((node) => node.name);
  const outage = input.verdict.unansweredSamples;
  return {
    method: {
      routeSet: "golden-path",
      probe: "shared Gateway, curl with no retries",
      restart: `${input.restart.via} ${input.restart.host} sudo -n systemctl restart ${input.restart.unit}`,
      sampleIntervalSeconds: k3sRestartDrill.sampleIntervalSeconds,
    },
    gateway: input.gateway,
    restart: {
      via: input.restart.via,
      host: input.restart.host,
      unit: input.restart.unit,
      inPlace: true,
      drained: false,
    },
    load: {
      requests: input.requests,
      failedRequests: 0,
      retries: 0,
      elapsedSeconds: input.elapsedSeconds,
    },
    apiOutage: {
      unansweredSamples: outage,
      longestUnansweredSeconds: input.verdict.longestUnansweredSeconds,
      returnedAfterSeconds: input.apiReturnedSeconds,
    },
    deployments: input.verdict.deployments,
    pods: { checked: checked.map((pod) => `${pod.namespace}/${pod.name}`) },
    nodes: { checked: nodes },
    gatewayErrorRatio: {
      value: 0,
      gated: false,
      source: "probe",
      note: "shadow until the gateway's error metric is scraped",
    },
    loadAverage: { start: input.loadAverage },
    host: input.host,
    evidence: `zero failed requests with no retries over ${input.requests} requests through the shared Gateway, across an in-place restart of ${input.restart.unit} on ${input.restart.host}; ${outage} unanswered sample(s) (longest run ${input.verdict.longestUnansweredRun} sample(s)) while the API server did not answer; lowest ready replicas against their minimum: ${input.verdict.deployments.map((floor) => `${floor.deployment} ${floor.lowestReady ?? "unread"}/${floor.minimumReady}`).join(", ") || "none"}; ${checked.length} running pods and ${nodes.length} node(s) checked after the restart`,
  };
}
