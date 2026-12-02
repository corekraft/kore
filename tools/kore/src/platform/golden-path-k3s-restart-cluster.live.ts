import type { Runner } from "../runtime/index.js";
import {
  deploymentOf,
  rolloutDrill,
  settled,
  type Deployment,
  type DeploymentDocument,
} from "./golden-path-rollout-support.js";
import {
  reason,
  type Probe,
  type RolloutContext,
  type Target,
} from "./golden-path-rollout-cluster.live.js";
import {
  isUnansweredRead,
  k3sRestartDrill,
  nodesOf,
  podsOf,
  type NodeListDocument,
  type NodeState,
  type PodListDocument,
  type PodState,
  type ReadySample,
} from "./golden-path-k3s-restart-support.js";
import { countRound, loadArgs } from "./route-load.js";
import { goldenPathRouteSet } from "./golden-path-routes.js";

export const k3sHost = "debian@kore-vps";

const tenth = (value: number): number => Math.round(value * 10) / 10;
const sleep = (seconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));
const elapsedSeconds = (since: number): number =>
  tenth((performance.now() - since) / 1000);

function kubectl(
  c: RolloutContext,
  namespace: string | undefined,
  args: string[],
) {
  return c.runner.run(
    "kubectl",
    [
      "--context",
      c.kubeContext,
      ...(namespace === undefined ? [] : ["--namespace", namespace]),
      ...args,
      "--request-timeout=10s",
    ],
    { capture: true },
  );
}

const deploymentArgs = (target: Target): string[] => [
  "get",
  "deployment",
  target.name,
  "--output",
  "json",
];

async function answeredStdout(
  c: RolloutContext,
  namespace: string | undefined,
  args: string[],
): Promise<string | undefined> {
  try {
    const { stdout } = await kubectl(c, namespace, args);
    return stdout;
  } catch (error) {
    if (isUnansweredRead(error)) {
      return undefined;
    }
    throw error;
  }
}

async function readDeployment(
  c: RolloutContext,
  target: Target,
): Promise<Deployment> {
  const { stdout } = await kubectl(c, target.namespace, deploymentArgs(target));
  return deploymentOf(JSON.parse(stdout) as DeploymentDocument);
}

async function readDeploymentIfAnswered(
  c: RolloutContext,
  target: Target,
): Promise<Deployment | undefined> {
  const stdout = await answeredStdout(
    c,
    target.namespace,
    deploymentArgs(target),
  );
  return stdout === undefined
    ? undefined
    : deploymentOf(JSON.parse(stdout) as DeploymentDocument);
}

export async function readReady(
  c: RolloutContext,
  targets: Target[],
): Promise<Record<string, number>> {
  const ready: Record<string, number> = {};
  for (const target of targets) {
    const deployment = await readDeployment(c, target);
    ready[`${target.namespace}/${target.name}`] = deployment.ready;
  }
  return ready;
}

async function readReadyIfAnswered(
  c: RolloutContext,
  targets: Target[],
): Promise<Record<string, number> | undefined> {
  const ready: Record<string, number> = {};
  for (const target of targets) {
    const deployment = await readDeploymentIfAnswered(c, target);
    if (deployment === undefined) {
      return undefined;
    }
    ready[`${target.namespace}/${target.name}`] = deployment.ready;
  }
  return ready;
}

async function allSettled(
  c: RolloutContext,
  targets: Target[],
): Promise<boolean> {
  for (const target of targets) {
    const deployment = await readDeploymentIfAnswered(c, target);
    if (deployment === undefined || !settled(deployment)) {
      return false;
    }
  }
  return true;
}

async function apiAnswers(c: RolloutContext): Promise<boolean> {
  const stdout = await answeredStdout(c, undefined, [
    "get",
    "--raw",
    "/readyz",
  ]);
  return stdout !== undefined;
}

export async function readPods(c: RolloutContext): Promise<PodState[]> {
  const pods: PodState[] = [];
  for (const namespace of [c.namespace, c.gateway.namespace]) {
    const { stdout } = await kubectl(c, namespace, [
      "get",
      "pods",
      "--output",
      "json",
    ]);
    pods.push(...podsOf(JSON.parse(stdout) as PodListDocument));
  }
  return pods;
}

export async function readNodes(c: RolloutContext): Promise<NodeState[]> {
  const { stdout } = await kubectl(c, undefined, [
    "get",
    "nodes",
    "--output",
    "json",
  ]);
  return nodesOf(JSON.parse(stdout) as NodeListDocument);
}

export async function restartK3s(runner: Runner): Promise<void> {
  try {
    await runner.run(
      "ssh",
      [
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=15",
        k3sHost,
        "sudo",
        "-n",
        "systemctl",
        "restart",
        k3sRestartDrill.unit,
      ],
      { capture: true },
    );
  } catch (error) {
    throw new Error(
      `restarting ${k3sRestartDrill.unit} over ssh to ${k3sHost} failed: ${reason(error)}; check the Tailscale SSH link to kore-vps and that its debian account runs systemctl with sudo -n`,
    );
  }
}

export async function sampleUntil(
  c: RolloutContext,
  targets: Target[],
  samples: ReadySample[],
  began: number,
  running: () => boolean,
): Promise<void> {
  while (running()) {
    const seconds = elapsedSeconds(began);
    const ready = await readReadyIfAnswered(c, targets);
    samples.push(
      ready === undefined
        ? { seconds, answered: false, ready: {} }
        : { seconds, answered: true, ready },
    );
    await sleep(k3sRestartDrill.sampleIntervalSeconds);
  }
}

export async function probeUntil(
  c: RolloutContext,
  probe: Probe,
  running: () => boolean,
): Promise<void> {
  try {
    do {
      for (const route of goldenPathRouteSet.routes) {
        const { stdout } = await c.runner.run(
          "curl",
          loadArgs(c.target, route.path),
          { capture: true },
        );
        probe.requests += countRound(
          route,
          stdout,
          rolloutDrill.requestsPerRoute,
        );
        if (!running()) {
          return;
        }
      }
    } while (running());
  } catch (error) {
    probe.failure = error;
  }
}

export function refuseOnFailure(probe: Probe, before: string): void {
  if (probe.failure !== undefined) {
    throw new Error(`a request failed ${before}: ${reason(probe.failure)}`);
  }
}

export async function warmUp(probe: Probe): Promise<void> {
  const round =
    goldenPathRouteSet.routes.length * rolloutDrill.requestsPerRoute;
  for (let waited = 0; ; waited += 1) {
    refuseOnFailure(probe, "before k3s was restarted");
    if (probe.requests >= round) {
      return;
    }
    if (waited >= rolloutDrill.warmupTimeoutSeconds) {
      throw new Error(
        `the probe answered ${probe.requests} of ${round} requests in ${rolloutDrill.warmupTimeoutSeconds} seconds before the restart; check the shared Gateway answers the golden-path routes`,
      );
    }
    await sleep(rolloutDrill.pollIntervalSeconds);
  }
}

export async function restartAndSettle(
  c: RolloutContext,
  targets: Target[],
  probe: Probe,
): Promise<number> {
  await restartK3s(c.runner);
  const restarted = performance.now();
  for (;;) {
    refuseOnFailure(probe, "while k3s restarted");
    if (await apiAnswers(c)) {
      break;
    }
    if (elapsedSeconds(restarted) >= k3sRestartDrill.apiTimeoutSeconds) {
      throw new Error(
        `the API server did not answer within ${k3sRestartDrill.apiTimeoutSeconds} seconds of the k3s restart; check the k3s unit on kore-vps with journalctl`,
      );
    }
    await sleep(rolloutDrill.pollIntervalSeconds);
  }
  const apiReturnedSeconds = elapsedSeconds(restarted);
  for (;;) {
    refuseOnFailure(probe, "after k3s came back");
    if (await allSettled(c, targets)) {
      break;
    }
    if (elapsedSeconds(restarted) >= rolloutDrill.rolloutTimeoutSeconds) {
      throw new Error(
        `the Deployments did not settle within ${rolloutDrill.rolloutTimeoutSeconds} seconds of the k3s restart; check their Pods' events`,
      );
    }
    await sleep(rolloutDrill.pollIntervalSeconds);
  }
  for (let held = 0; held < k3sRestartDrill.holdSeconds; held += 1) {
    refuseOnFailure(probe, "while the probe held after the restart");
    await sleep(k3sRestartDrill.sampleIntervalSeconds);
  }
  return apiReturnedSeconds;
}
