import { describe, expect, test } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { FailFastError } from "./fail-fast.js";
import { applyFor } from "./substrate-up-config.js";
import { goldenPorts, sharedPorts } from "./substrate-up-ports.js";
import { fakeCluster, upRepository } from "./substrate-up-support.js";
import {
  substrateSetupOwner,
  type SubstrateSettings,
} from "./substrate-start.js";

const substrateNamespace = "ate-system";
const serviceNamespace = "agent-runtime--nonprod";
const cronNamespace = "agent-runtime-cron";
const stuckName = "agent-runtime-stuck-0";
const minute = 60 * 1000;

const closedOff: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: false,
};
const opened: SubstrateSettings = {
  storeWrites: true,
  bootstrapOwners: [substrateSetupOwner],
  sandboxApi: false,
};

function sharedClock() {
  let now = 0;
  return {
    now: () => now,
    sleep: async (ms: number) => {
      now += ms;
    },
  };
}

type Clock = ReturnType<typeof sharedClock>;

interface Stuck {
  namespace: string;
  helmMs: number;
  rolloutMs: number;
  jobsHang: boolean;
}

function result(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function namespaceOf(args: readonly string[]): string | undefined {
  const at = args.indexOf("--namespace");
  return args[at === -1 ? args.indexOf("-n") + 1 : at + 1];
}

async function takes(clock: Clock, ms: number, signal?: AbortSignal) {
  const until = clock.now() + ms;
  while (clock.now() < until) {
    if (signal?.aborted) {
      throw new Error("stopped by the watch");
    }
    await clock.sleep(1000);
  }
}

function stuckPod() {
  return {
    metadata: { name: stuckName },
    spec: { nodeName: "node-a" },
    status: {
      containerStatuses: [
        {
          name: "agent",
          restartCount: 0,
          state: { waiting: { reason: "ImagePullBackOff" } },
        },
      ],
    },
  };
}

function clusterWithStuckPod(
  stuck: Stuck,
  clock: Clock,
  cluster: ReturnType<typeof fakeCluster>,
): Runner {
  return {
    run: async (command, args, options) => {
      const line = [command, ...args].join(" ");
      const signal = options?.signal;
      if (line.includes(" get pods") && namespaceOf(args) === stuck.namespace) {
        return result(JSON.stringify({ items: [stuckPod()] }));
      }
      if (command === "helm" && args[0] === "upgrade") {
        await takes(clock, stuck.helmMs, signal);
      }
      if (line.includes("rollout status")) {
        await takes(clock, stuck.rolloutMs, signal);
      }
      if (stuck.jobsHang && line.includes(" get job ")) {
        if (signal?.aborted) {
          throw new Error("stopped by the watch");
        }
        return result("{}");
      }
      return cluster.runner.run(command, args, options);
    },
  };
}

function setup(stuck: Stuck, start: Parameters<typeof fakeCluster>[0] = {}) {
  const cluster = fakeCluster(start);
  const clock = sharedClock();
  const repository = upRepository("local");
  const reads = {
    runner: clusterWithStuckPod(stuck, clock, cluster),
    kubeContext: repository.environment.kubeContext,
  };
  const apply = applyFor(repository, reads, cluster.files, closedOff, {
    clock,
  });
  return { cluster, clock, apply };
}

async function failureOf(run: () => Promise<unknown>): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe("the start's waits on the opened work watch the namespace they wait in", () => {
  test("a stuck pod stops the substrate helm upgrade early and names the pod", async () => {
    const { apply } = setup({
      namespace: substrateNamespace,
      helmMs: 30 * minute,
      rolloutMs: 0,
      jobsHang: false,
    });

    const error = await failureOf(() =>
      sharedPorts(apply).applySettings(opened),
    );

    expect(error).toBeInstanceOf(FailFastError);
    expect((error as Error).message).toContain(stuckName);
  });

  test("a stuck pod stops the service rollout wait early and names the pod", async () => {
    const { apply } = setup({
      namespace: serviceNamespace,
      helmMs: 0,
      rolloutMs: 30 * minute,
      jobsHang: false,
    });

    const error = await failureOf(() =>
      sharedPorts(apply).applySettings(opened),
    );

    expect(error).toBeInstanceOf(FailFastError);
    expect((error as Error).message).toContain(stuckName);
  });

  test("a stuck pod stops the golden Job wait early and names the pod", async () => {
    const { apply, clock } = setup({
      namespace: cronNamespace,
      helmMs: 0,
      rolloutMs: 0,
      jobsHang: true,
    });
    const rendered = {
      templateName: "sandbox-0123456789ab",
      namespaces: {
        cron: cronNamespace,
        ledger: "agent-runtime-substrate-setup",
      },
    };

    const error = await failureOf(() =>
      goldenPorts(apply, rendered, clock).work(),
    );

    expect(error).toBeInstanceOf(FailFastError);
    expect((error as Error).message).toContain(stuckName);
  });
});

describe("the closing upgrades run without the watch", () => {
  test("a stuck pod in the namespace does not stop the close, which finishes and closes the store", async () => {
    const { apply, cluster } = setup(
      {
        namespace: substrateNamespace,
        helmMs: 2 * minute,
        rolloutMs: 0,
        jobsHang: false,
      },
      { storeWrites: true, owners: [substrateSetupOwner] },
    );

    await sharedPorts(apply).applySettings(closedOff);

    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(["kore-no-bootstrap-owner"]);
  });
});
