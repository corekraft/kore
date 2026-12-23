import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  object,
  substrateCluster,
} from "./agent-substrate-admission-cluster-support.js";
import {
  admitted,
  refused,
  spec,
  worker,
  workerPod,
  type Change,
  type WorkerPod,
} from "./agent-substrate-admission-pod-support.js";

const enabled = process.env["KORE_CHECK_SUBSTRATE_ADMISSION"] === "1";
const cluster = substrateCluster();

const changed = (change: Change) => {
  const pod = workerPod();
  change(pod, pod.spec.containers[0]);
  return cluster.dryRun(pod);
};

async function startCluster() {
  await cluster.start([
    object("Namespace", "agent-sandbox-workers"),
    object("ServiceAccount", "ateworker", "agent-sandbox-workers"),
    object("ServiceAccount", "other", "agent-sandbox-workers"),
  ]);
  await cluster.eventually("the refusal of a bad worker pod", async () =>
    (await changed(spec({ hostNetwork: true }))).output.includes(
      "agent-substrate-worker-pod",
    ),
  );
  await sleep(5000);
}

function workerPodTests() {
  test.each(admitted)("admits the worker pod %s", async (_, change) => {
    const answer = await changed(change);
    expect(answer.code, answer.output).toBe(0);
  });

  test("refuses an ephemeral container in a worker pod that runs", async () => {
    const created = await cluster.kubectl(["create", "-f", "-"], workerPod());
    expect(created.code, created.output).toBe(0);
    const path = "/api/v1/namespaces/agent-sandbox-workers/pods/pool-worker";
    const pod: WorkerPod = JSON.parse(
      (await cluster.kubectl(["get", "--raw", path])).output,
    );
    pod.spec.ephemeralContainers = [{ name: "debug", image: worker }];
    const answer = await cluster.kubectl(
      ["replace", "--raw", `${path}/ephemeralcontainers?dryRun=All`, "-f", "-"],
      pod,
    );
    expect(answer.code, answer.output).not.toBe(0);
    expect(answer.output).toContain("agent-substrate-worker-pod");
  });

  test.each(refused)("refuses a worker pod with %s", async (_, change) => {
    const answer = await changed(change);
    expect(answer.code, answer.output).not.toBe(0);
    expect(answer.output).toContain("agent-substrate-worker-pod");
  });
}

describe.skipIf(!enabled)(
  "admission of Agent Substrate on the pinned API server",
  () => {
    beforeAll(startCluster, 600_000);
    afterAll(() => cluster.stop(), 120_000);
    workerPodTests();
  },
);

test.skipIf(enabled)(
  "the admission check of Agent Substrate is opt-in: set KORE_CHECK_SUBSTRATE_ADMISSION=1 (needs docker)",
  () => undefined,
);
