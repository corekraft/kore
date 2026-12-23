import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const enabled = process.env["KORE_CHECK_SUBSTRATE_ADMISSION"] === "1";
const image =
  "rancher/k3s:v1.37.2-k3s1@sha256:21ea6e0fac4e3930c2ce8aa40ddd41a8b18cb3e9a0222c030dc005e7e88c4332";
const workerImage =
  "ghcr.io/agent-substrate/substrate/ateworker-gvisor:v1.1.0@sha256:f2743fde2cf0a479ea4e0e058c62e4a3ca6ac09b3054384c1b3ce34aced9f6ca";
const capabilities = [
  "NET_ADMIN",
  "SYS_ADMIN",
  "SETUID",
  "SETGID",
  "DAC_OVERRIDE",
  "FOWNER",
  "CHOWN",
  "NET_RAW",
  "SETFCAP",
  "IPC_LOCK",
];
const identity = "podidentity.podcert.ate.dev/identity";
const trust = (signerName: string) => ({
  clusterTrustBundle: {
    signerName,
    labelSelector: { matchLabels: { "podcert.ate.dev/canarying": "live" } },
    path: "trust-bundle.pem",
  },
});

type Json = Record<string, any>;

function workerPod(): Json {
  return {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      name: "pool-worker",
      namespace: "agent-sandbox-workers",
      labels: { "ate.dev/worker-pool": "pool" },
    },
    spec: {
      serviceAccountName: "ateworker",
      automountServiceAccountToken: false,
      securityContext: { runAsUser: 0, runAsGroup: 0 },
      containers: [
        {
          name: "worker",
          image: workerImage,
          args: ["--pod-uid=$(POD_UID)"],
          ports: [{ name: "https", containerPort: 443 }],
          readinessProbe: { httpGet: { path: "/readyz", port: 8080 } },
          env: [
            {
              name: "POD_UID",
              valueFrom: { fieldRef: { fieldPath: "metadata.uid" } },
            },
            { name: "ATE_PPROF_BLOCK_RATE", value: "0" },
          ],
          securityContext: {
            runAsUser: 0,
            runAsGroup: 0,
            privileged: false,
            allowPrivilegeEscalation: false,
            appArmorProfile: { type: "Unconfined" },
            seccompProfile: { type: "Unconfined" },
            capabilities: { drop: ["ALL"], add: [...capabilities] },
          },
          volumeMounts: [
            { name: "ate-base", mountPath: "/var/lib/ate" },
            { name: "identity", mountPath: "/run/identity", readOnly: true },
          ],
        },
      ],
      volumes: [
        {
          name: "capacity",
          downwardAPI: {
            items: [
              {
                path: "cpu",
                resourceFieldRef: {
                  containerName: "worker",
                  resource: "limits.cpu",
                },
              },
            ],
          },
        },
        {
          name: "ate-base",
          hostPath: { path: "/var/lib/ate", type: "DirectoryOrCreate" },
        },
        {
          name: "identity",
          projected: {
            sources: [
              {
                podCertificate: {
                  signerName: identity,
                  keyType: "ECDSAP256",
                  credentialBundlePath: "credential-bundle.pem",
                },
              },
              trust(identity),
            ],
          },
        },
        {
          name: "egress-trust",
          projected: {
            sources: [trust("servicedns.podcert.ate.dev/identity")],
          },
        },
      ],
    },
  };
}

type Change = (pod: Json, worker: Json) => void;

const volume =
  (source: Json): Change =>
  (pod) => {
    pod.spec.volumes.push({ name: "extra", ...source });
  };
const env =
  (entry: Json): Change =>
  (_, worker) => {
    worker.env.push(entry);
  };

const refused: [string, Change][] = [
  [
    "another image",
    (_, c) =>
      (c.image = `${workerImage.split("@")[0]}@sha256:${"a".repeat(64)}`),
  ],
  ["an image with no digest", (_, c) => (c.image = "alpine:3")],
  [
    "one more capability",
    (_, c) => c.securityContext.capabilities.add.push("SYS_MODULE"),
  ],
  ["one capability less", (_, c) => c.securityContext.capabilities.add.pop()],
  [
    "capabilities that drop nothing",
    (_, c) => delete c.securityContext.capabilities.drop,
  ],
  [
    "a privileged container",
    (_, c) =>
      (c.securityContext = {
        ...c.securityContext,
        privileged: true,
        allowPrivilegeEscalation: true,
      }),
  ],
  ["the host network", (p) => (p.spec.hostNetwork = true)],
  ["the host process namespace", (p) => (p.spec.hostPID = true)],
  ["the host shared memory", (p) => (p.spec.hostIPC = true)],
  ["a host port", (_, c) => (c.ports[0].hostPort = 443)],
  ["a parent of the node state", volume({ hostPath: { path: "/var/lib" } })],
  [
    "the node state with a trailing slash",
    volume({ hostPath: { path: "/var/lib/ate/" } }),
  ],
  ["another host path", volume({ hostPath: { path: "/etc" } })],
  ["a part of a host path", (_, c) => (c.volumeMounts[0].subPath = "actors")],
  ["a Secret volume", volume({ secret: { secretName: "x" } })],
  ["a ConfigMap volume", volume({ configMap: { name: "x" } })],
  [
    "a projected ServiceAccount token",
    volume({
      projected: {
        sources: [{ serviceAccountToken: { audience: "other", path: "t" } }],
      },
    }),
  ],
  [
    "a projected Secret",
    volume({ projected: { sources: [{ secret: { name: "x" } }] } }),
  ],
  [
    "a certificate of another signer",
    volume({
      projected: {
        sources: [
          {
            podCertificate: {
              signerName: "servicedns.podcert.ate.dev/identity",
              keyType: "ECDSAP256",
              credentialBundlePath: "c.pem",
            },
          },
        ],
      },
    }),
  ],
  [
    "a variable from a Secret",
    env({ name: "A", valueFrom: { secretKeyRef: { name: "x", key: "k" } } }),
  ],
  [
    "a variable from a ConfigMap",
    env({ name: "A", valueFrom: { configMapKeyRef: { name: "x", key: "k" } } }),
  ],
  [
    "all variables of a ConfigMap",
    (_, c) => (c.envFrom = [{ configMapRef: { name: "x" } }]),
  ],
  ["another ServiceAccount", (p) => (p.spec.serviceAccountName = "other")],
  ["a mounted API token", (p) => (p.spec.automountServiceAccountToken = true)],
  ["its own command", (_, c) => (c.command = ["sh"])],
  [
    "a command probe",
    (_, c) => (c.livenessProbe = { exec: { command: ["sh"] } }),
  ],
  [
    "a second container before the worker",
    (p, c) =>
      (p.spec.initContainers = [
        { ...c, name: "first", ports: [], readinessProbe: undefined },
      ]),
  ],
];

const nodeState: [string, string, string, string, boolean][] = [
  ["refuses the node state", "default", "other", "/var/lib/ate", false],
  [
    "refuses a folder below the node state",
    "default",
    "other",
    "/var/lib/ate/actors",
    false,
  ],
  ["refuses a folder above the node state", "default", "other", "/var", false],
  ["refuses the root of the node", "default", "other", "/", false],
  [
    "refuses another part of ate-system",
    "ate-system",
    "other",
    "/var/lib/ate",
    false,
  ],
  ["admits atelet", "ate-system", "atelet", "/var/lib/ate", true],
  [
    "admits a folder beside the node state",
    "default",
    "other",
    "/var/lib/rancher",
    true,
  ],
];

describe.skipIf(!enabled)(
  "admission of Agent Substrate on the pinned API server",
  () => {
    const container = `kore-substrate-admission-${randomBytes(4).toString("hex")}`;

    const kubectl = (args: string[], input?: string) =>
      new Promise<{ code: number; output: string }>((resolve) => {
        const child = spawn("docker", [
          "exec",
          "-i",
          container,
          "kubectl",
          ...args,
        ]);
        let output = "";
        child.stdout.on("data", (chunk) => (output += chunk));
        child.stderr.on("data", (chunk) => (output += chunk));
        child.on("close", (code) => resolve({ code: code ?? 1, output }));
        child.stdin.end(input ?? "");
      });

    const dryRun = (object: Json) =>
      kubectl(
        ["create", "--dry-run=server", "-f", "-"],
        JSON.stringify(object),
      );

    async function eventually(what: string, check: () => Promise<boolean>) {
      for (let attempt = 0; attempt < 180; attempt++) {
        if (await check()) return;
        await sleep(1000);
      }
      throw new Error(
        `${what} did not happen in 180 s. Read the log with: docker logs ${container}`,
      );
    }

    beforeAll(async () => {
      await run("docker", [
        "run",
        "-d",
        "--name",
        container,
        "--memory",
        "1500m",
        "--privileged",
        image,
        "server",
        "--disable-agent",
        "--disable=traefik,servicelb,metrics-server,local-storage,coredns",
      ]);
      await eventually(
        "the API server",
        async () =>
          (await kubectl(["get", "serviceaccount", "default"])).code === 0,
      );
      const account = (namespace: string, name: string) => ({
        apiVersion: "v1",
        kind: "ServiceAccount",
        metadata: { namespace, name },
      });
      const setup = [
        {
          apiVersion: "v1",
          kind: "Namespace",
          metadata: { name: "ate-system" },
        },
        {
          apiVersion: "v1",
          kind: "Namespace",
          metadata: { name: "agent-sandbox-workers" },
        },
        account("agent-sandbox-workers", "ateworker"),
        account("agent-sandbox-workers", "other"),
        account("ate-system", "atelet"),
        account("ate-system", "other"),
        account("default", "other"),
      ];
      const made = await kubectl(
        ["apply", "-f", "-"],
        JSON.stringify({ apiVersion: "v1", kind: "List", items: setup }),
      );
      expect(made.output).not.toMatch(/error/i);
      const policies = await readFile(
        join(
          await findRoot(),
          "infra/charts/platform-substrate/patches/admission.yaml",
        ),
        "utf8",
      );
      const applied = await kubectl(["apply", "-f", "-"], policies);
      expect(applied.code, applied.output).toBe(0);
      await eventually("the refusal of a bad worker pod", async () => {
        const bad = workerPod();
        bad.spec.hostNetwork = true;
        bad.spec.volumes.push({ name: "extra", hostPath: { path: "/" } });
        const { output } = await dryRun(bad);
        return (
          output.includes("agent-substrate-worker-pod") ||
          output.includes("agent-substrate-node-state")
        );
      });
      await sleep(5000);
    }, 600_000);

    afterAll(async () => {
      await run("docker", ["rm", "-f", "-v", container]).catch(() => undefined);
    }, 120_000);

    test("admits the worker pod that atecontroller makes", async () => {
      const answer = await dryRun(workerPod());
      expect(answer.code, answer.output).toBe(0);
    });

    test.each(refused)("refuses a worker pod with %s", async (_, change) => {
      const pod = workerPod();
      change(pod, pod.spec.containers[0]);
      const answer = await dryRun(pod);
      expect(answer.code, answer.output).not.toBe(0);
      expect(answer.output).toMatch(/agent-substrate-(worker-pod|node-state)/);
    });

    test.each(nodeState)(
      "%s",
      async (_, namespace, serviceAccountName, path, admitted) => {
        const answer = await dryRun({
          apiVersion: "v1",
          kind: "Pod",
          metadata: { name: "probe", namespace },
          spec: {
            serviceAccountName,
            containers: [{ name: "probe", image: "alpine:3" }],
            volumes: [{ name: "host", hostPath: { path } }],
          },
        });
        expect(answer.code === 0, answer.output).toBe(admitted);
      },
    );

    const local = {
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

    test.each([
      ["refuses a hostPath", { hostPath: { path: "/var/lib/ate" } }, false],
      ["refuses a parent hostPath", { hostPath: { path: "/var/lib" } }, false],
      [
        "refuses a local",
        { local: { path: "/var/lib/ate/actors" }, nodeAffinity: local },
        false,
      ],
      ["admits another hostPath", { hostPath: { path: "/srv/data" } }, true],
    ])(
      "%s persistent volume for the node state rule",
      async (_, source, admitted) => {
        const answer = await dryRun({
          apiVersion: "v1",
          kind: "PersistentVolume",
          metadata: { name: "probe" },
          spec: {
            capacity: { storage: "1Gi" },
            accessModes: ["ReadWriteOnce"],
            ...source,
          },
        });
        expect(answer.code === 0, answer.output).toBe(admitted);
      },
    );
  },
);

test.skipIf(enabled)(
  "the admission check of Agent Substrate is opt-in: set KORE_CHECK_SUBSTRATE_ADMISSION=1 (needs docker)",
  () => undefined,
);
