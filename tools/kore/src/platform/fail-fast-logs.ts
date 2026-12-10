import { CommandError, type Runner } from "../runtime/index.js";
import { NOT_YET_THERE } from "./readiness-poll.js";

const INSTANCE_LABEL = "app.kubernetes.io/instance";
const LOG_LINES = "20";

interface ContainerStatus {
  name: string;
  ready?: boolean;
  restartCount?: number;
}
interface PodItem {
  metadata: { name: string; labels?: Record<string, string> };
  status?: { phase?: string; containerStatuses?: ContainerStatus[] };
}

function belongsToRelease(pod: PodItem, release: string): boolean {
  const instance = pod.metadata.labels?.[INSTANCE_LABEL];
  return instance === undefined || instance === release;
}

function notReady(pod: PodItem): boolean {
  return (
    pod.status?.phase === "Running" &&
    (pod.status.containerStatuses ?? []).some(
      (status) => status.ready === false,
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
    if (error instanceof CommandError || NOT_YET_THERE.test(String(error))) {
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
    if (error instanceof CommandError) {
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
  const restarted = (pod.status?.containerStatuses ?? []).filter(
    (status) => (status.restartCount ?? 0) > 0,
  );
  const current = await logsOf(runner, base, [
    name,
    "--all-containers",
    "--prefix",
  ]);
  const previous = await Promise.all(
    restarted.map((status) =>
      logsOf(runner, base, [name, "--container", status.name, "--previous"]),
    ),
  );
  return [current, ...previous].filter((text) => text !== "").join("\n");
}

export async function notReadyPodLogs(
  runner: Runner,
  base: string[],
  release: string,
): Promise<Map<string, string>> {
  const pods = (await listPods(runner, base)).filter(
    (pod) => belongsToRelease(pod, release) && notReady(pod),
  );
  const read = await Promise.all(
    pods.map(
      async (pod) =>
        [pod.metadata.name, await podLogs(runner, base, pod)] as const,
    ),
  );
  return new Map(read.filter(([, text]) => text !== ""));
}
