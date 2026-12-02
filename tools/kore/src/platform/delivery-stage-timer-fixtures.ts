import type { StageTime } from "./delivery-stage-timeline.js";
import { fakeRunner } from "./platform-support.js";
import {
  DeliveryStageTimer,
  type DeliveryTimerOptions,
} from "./delivery-stage-timer.js";

export const MERGED = "2026-11-18T10:00:00Z";
export const MERGED_MS = Date.parse(MERGED);

export const options: DeliveryTimerOptions = {
  service: "shop",
  environment: "local",
  kubeContext: "k3d-kore-local",
  host: "shop.platform.kore.internal",
  mergedAt: MERGED,
};

export const STAGES: StageTime[] = [
  { stage: "namespace", seconds: 5 },
  { stage: "sync", seconds: 10 },
  { stage: "admission", seconds: 2 },
  { stage: "certificate", seconds: 33 },
  { stage: "rollout", seconds: 30 },
  { stage: "readiness", seconds: 5 },
];

export const NOT_FOUND = Symbol("not found");

export const SHARED_ROUTE = {
  status: {
    parents: [
      {
        conditions: [
          {
            type: "Accepted",
            status: "True",
            lastTransitionTime: "2026-11-18T10:00:40Z",
          },
          {
            type: "ResolvedRefs",
            status: "True",
            lastTransitionTime: "2026-11-18T10:00:41Z",
          },
        ],
      },
    ],
  },
};

export const COLD = {
  namespace: { metadata: { creationTimestamp: "2026-11-18T10:00:05Z" } },
  route: NOT_FOUND,
  application: {
    status: { operationState: { finishedAt: "2026-11-18T10:00:15Z" } },
  },
  pods: {
    items: [
      { metadata: { creationTimestamp: "2026-11-18T10:00:17Z" } },
      { metadata: { creationTimestamp: "2026-11-18T10:00:19Z" } },
    ],
  },
  certificate: {
    status: {
      conditions: [
        {
          type: "Ready",
          status: "True",
          lastTransitionTime: "2026-11-18T10:00:50Z",
        },
      ],
    },
  },
  deployments: {
    items: [
      {
        status: {
          conditions: [
            {
              type: "Progressing",
              status: "True",
              reason: "NewReplicaSetAvailable",
              lastUpdateTime: "2026-11-18T10:01:20Z",
            },
            {
              type: "Available",
              status: "True",
              lastTransitionTime: "2026-11-18T10:01:25Z",
            },
          ],
        },
      },
      {
        status: {
          conditions: [
            {
              type: "Progressing",
              status: "True",
              reason: "NewReplicaSetAvailable",
              lastUpdateTime: "2026-11-18T10:01:10Z",
            },
            {
              type: "Available",
              status: "True",
              lastTransitionTime: "2026-11-18T10:01:12Z",
            },
          ],
        },
      },
    ],
  },
};

export type Cluster = Record<string, unknown>;

export function clusterReply(cluster: Cluster) {
  const byResource: Record<string, unknown> = {
    namespace: cluster.namespace,
    application: cluster.application,
    pods: cluster.pods,
    httproute: cluster.route,
    certificate: cluster.certificate,
    deployments: cluster.deployments,
  };
  return (command: string, args: readonly string[]): string => {
    const resource = args[args.indexOf("get") + 1] ?? "";
    const reply = byResource[resource];
    if (reply === undefined) {
      throw new Error(`unexpected read ${command} ${args.join(" ")}`);
    }
    if (reply === NOT_FOUND) {
      throw new Error(
        `${command} ${args.join(" ")} failed (1): Error from server (NotFound): ${resource} "${args[args.indexOf("get") + 2]}" not found`,
      );
    }
    return JSON.stringify(reply);
  };
}

export function timerWith(cluster: Cluster) {
  const { runner, run } = fakeRunner(clusterReply(cluster));
  const timer = new DeliveryStageTimer(runner, options, {
    now: () => Date.parse("2026-11-18T10:05:00Z"),
  });
  return { timer, run };
}

export function readOrder(run: ReturnType<typeof fakeRunner>["run"]): string[] {
  return run.mock.calls.map(([, args]) => args[args.indexOf("get") + 1] ?? "");
}
