import {
  CommandError,
  CommandTimeoutError,
  type Runner,
} from "../runtime/index.js";

const INSTANCE_LABEL = "app.kubernetes.io/instance";
const LOG_LINES = "20";
const MISSING_NAMESPACE = /namespaces? "[^"]*" not found/;
const LOGS_NOT_THERE_YET =
  /\bpods? "[^"]*" not found|\bcontainer (?:"[^"]*" )?not found|is waiting to start/i;

interface ContainerStatus {
  name: string;
  ready?: boolean;
  restartCount?: number;
}
interface PodItem {
  metadata: { name: string; labels?: Record<string, string> };
  status?: {
    phase?: string;
    initContainerStatuses?: ContainerStatus[];
    containerStatuses?: ContainerStatus[];
  };
}

function belongsToRelease(pod: PodItem, release: string): boolean {
  const instance = pod.metadata.labels?.[INSTANCE_LABEL];
  return instance === undefined || instance === release;
}

export interface PodLogs {
  pod: string;
  ready: boolean;
  text: string;
}

function hasRestarted(status: ContainerStatus): boolean {
  return (status.restartCount ?? 0) > 0;
}

function allContainers(pod: PodItem): ContainerStatus[] {
  return [
    ...(pod.status?.initContainerStatuses ?? []),
    ...(pod.status?.containerStatuses ?? []),
  ];
}

function running(pod: PodItem): boolean {
  return pod.status?.phase === "Running";
}

function started(pod: PodItem): boolean {
  return (
    running(pod) ||
    pod.status?.phase === "Failed" ||
    allContainers(pod).some(hasRestarted)
  );
}

function ready(pod: PodItem): boolean {
  return (
    running(pod) &&
    (pod.status?.containerStatuses ?? []).every(
      (status) => status.ready === true,
    )
  );
}

async function listPods(runner: Runner, base: string[]): Promise<PodItem[]> {
  try {
    const { stdout } = await runner.run(
      "kubectl",
      [...base, "get", "pods", "--output", "json"],
      { capture: true },
    );
    return (JSON.parse(stdout) as { items: PodItem[] }).items;
  } catch (error) {
    if (
      error instanceof CommandError &&
      !(error instanceof CommandTimeoutError) &&
      MISSING_NAMESPACE.test(error.result.stderr)
    ) {
      return [];
    }
    throw error;
  }
}

async function logsOf(
  runner: Runner,
  base: string[],
  target: string[],
): Promise<string> {
  try {
    const { stdout } = await runner.run(
      "kubectl",
      [...base, "logs", ...target, "--tail", LOG_LINES],
      { capture: true },
    );
    return stdout.trim();
  } catch (error) {
    if (error instanceof CommandTimeoutError) {
      throw error;
    }
    if (
      error instanceof CommandError &&
      LOGS_NOT_THERE_YET.test(error.result.stderr)
    ) {
      return "";
    }
    throw error;
  }
}

async function podLogs(
  runner: Runner,
  base: string[],
  pod: PodItem,
): Promise<string> {
  const name = pod.metadata.name;
  const current = await logsOf(runner, base, [
    name,
    "--all-containers",
    "--prefix",
  ]);
  const previous = await Promise.all(
    allContainers(pod)
      .filter(hasRestarted)
      .map((status) =>
        logsOf(runner, base, [name, "--container", status.name, "--previous"]),
      ),
  );
  return [current, ...previous].filter((text) => text !== "").join("\n");
}

export async function releasePodLogs(
  runner: Runner,
  base: string[],
  release: string,
): Promise<PodLogs[]> {
  const pods = (await listPods(runner, base)).filter((pod) =>
    belongsToRelease(pod, release),
  );
  return Promise.all(
    pods.map(async (pod) => {
      const isReady = ready(pod);
      const text =
        !isReady && started(pod) ? await podLogs(runner, base, pod) : "";
      return { pod: pod.metadata.name, ready: isReady, text };
    }),
  );
}
