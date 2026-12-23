import { setTimeout as sleep } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  object,
  substrateCluster,
} from "./agent-substrate-admission-cluster-support.js";
import {
  admittedPods,
  ateletPod,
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

const mounted = (namespace: string, serviceAccountName: string, path: string) =>
  cluster.kubectl(["create", "--dry-run=server", "-f", "-"], {
    apiVersion: "v1",
    kind: "Pod",
    metadata: { name: "probe", namespace },
    spec: {
      serviceAccountName,
      containers: [{ name: "probe", image: "alpine:3" }],
      volumes: [{ name: "host", hostPath: { path } }],
    },
  });

async function startCluster() {
  await cluster.start([
    object("Namespace", "agent-sandbox-workers"),
    object("Namespace", "ate-system"),
    object("ServiceAccount", "ateworker", "agent-sandbox-workers"),
    object("ServiceAccount", "other", "agent-sandbox-workers"),
    object("ServiceAccount", "atelet", "ate-system"),
    object("ServiceAccount", "other", "ate-system"),
    object("ServiceAccount", "other", "default"),
    object("ServiceAccount", "atelet", "default"),
  ]);
  await cluster.eventually("the refusal of a bad worker pod", async () =>
    (await changed(spec({ hostNetwork: true }))).output.includes(
      "agent-substrate-worker-pod",
    ),
  );
  await cluster.eventually(
    "the refusal of the node state",
    async () => (await mounted("default", "other", "/")).code !== 0,
  );
  await sleep(5000);
}

function workerPodTests() {
  test.each(admittedPods)("admits the worker pod %s", async (_, change) => {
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

function hostPathTests() {
  test.each([
    ["refuses the node state", "default", "other", "/var/lib/ate", false],
    [
      "refuses a folder below the node state",
      "default",
      "other",
      "/var/lib/ate/actors",
      false,
    ],
    ["refuses a parent of the node state", "default", "other", "/var", false],
    ["refuses the root of the node", "default", "other", "/", false],
    [
      "refuses another part of ate-system",
      "ate-system",
      "other",
      "/var/lib/ate",
      false,
    ],
    ["admits atelet", "ate-system", "atelet", "/var/lib/ate", true],
    ["admits another folder", "default", "other", "/var/lib/rancher", true],
  ] as const)(
    "%s for a host path mount",
    async (_, namespace, account, path, admitted) => {
      const answer = await mounted(namespace, account, path);
      expect(answer.code === 0, answer.output).toBe(admitted);
    },
  );
}

function ateletPodTests() {
  test("admits the atelet pod of the release as atelet of ate-system", async () => {
    const answer = await cluster.dryRun(
      await ateletPod("ate-system", "atelet"),
    );
    expect(answer.code, answer.output).toBe(0);
  });

  test.each([
    ["another account of ate-system", "ate-system", "other"],
    ["the account atelet of another namespace", "default", "atelet"],
  ])(
    "refuses the atelet pod of the release as %s",
    async (_, namespace, account) => {
      const answer = await cluster.dryRun(await ateletPod(namespace, account));
      expect(answer.code, answer.output).not.toBe(0);
      expect(answer.output).toContain("agent-substrate-node-state");
    },
  );
}

const onNode = {
  required: {
    nodeSelectorTerms: [
      {
        matchExpressions: [
          { key: "kubernetes.io/hostname", operator: "Exists" },
        ],
      },
    ],
  },
};

function persistentVolumeTests() {
  test.each([
    ["refuses a hostPath", { hostPath: { path: "/var/lib/ate" } }, false],
    ["refuses a parent hostPath", { hostPath: { path: "/var/lib" } }, false],
    [
      "refuses a local",
      { local: { path: "/var/lib/ate/actors" }, nodeAffinity: onNode },
      false,
    ],
    ["admits another hostPath", { hostPath: { path: "/srv/data" } }, true],
  ])(
    "%s persistent volume for the node state rule",
    async (_, source, admitted) => {
      const answer = await cluster.kubectl(
        ["create", "--dry-run=server", "-f", "-"],
        {
          apiVersion: "v1",
          kind: "PersistentVolume",
          metadata: { name: "probe" },
          spec: {
            capacity: { storage: "1Gi" },
            accessModes: ["ReadWriteOnce"],
            ...source,
          },
        },
      );
      expect(answer.code === 0, answer.output).toBe(admitted);
    },
  );
}

describe.skipIf(!enabled)(
  "admission of Agent Substrate on the pinned API server",
  () => {
    beforeAll(startCluster, 600_000);
    afterAll(() => cluster.stop(), 120_000);
    workerPodTests();
    ateletPodTests();
    hostPathTests();
    persistentVolumeTests();
  },
);

test.skipIf(enabled)(
  "the admission check of Agent Substrate is opt-in: set KORE_CHECK_SUBSTRATE_ADMISSION=1 (needs docker)",
  () => undefined,
);
