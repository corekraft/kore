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
const worker =
  "ghcr.io/agent-substrate/substrate/ateworker-gvisor:v1.1.0@sha256:f2743fde2cf0a479ea4e0e058c62e4a3ca6ac09b3054384c1b3ce34aced9f6ca";
const capabilities =
  "NET_ADMIN SYS_ADMIN SETUID SETGID DAC_OVERRIDE FOWNER CHOWN NET_RAW SETFCAP IPC_LOCK".split(
    " ",
  );
const identity = "podidentity.podcert.ate.dev/identity";
const serving = "servicedns.podcert.ate.dev/identity";

type Json = Record<string, any>;

const trust = (signerName: string) => ({
  clusterTrustBundle: { signerName, path: "trust-bundle.pem" },
});
const certificate = (signerName: string) => ({
  podCertificate: {
    signerName,
    keyType: "ECDSAP256",
    credentialBundlePath: "credential-bundle.pem",
  },
});
const variable = (name: string, valueFrom: Json) => ({ name, valueFrom });

function workerPod(): Json {
  return {
    apiVersion: "v1",
    kind: "Pod",
    metadata: { name: "pool-worker", namespace: "agent-sandbox-workers" },
    spec: {
      serviceAccountName: "ateworker",
      automountServiceAccountToken: false,
      securityContext: { runAsUser: 0, runAsGroup: 0 },
      containers: [
        {
          name: "worker",
          image: worker,
          args: ["--pod-uid=$(POD_UID)"],
          ports: [{ name: "https", containerPort: 443 }],
          readinessProbe: { httpGet: { path: "/readyz", port: 8080 } },
          env: [
            variable("POD_UID", { fieldRef: { fieldPath: "metadata.uid" } }),
            { name: "ATE_PPROF_BLOCK_RATE", value: "0" },
          ],
          securityContext: {
            privileged: false,
            allowPrivilegeEscalation: false,
            appArmorProfile: { type: "Unconfined" },
            seccompProfile: { type: "Unconfined" },
            capabilities: { drop: ["ALL"], add: [...capabilities] },
          },
          volumeMounts: [{ name: "ate-base", mountPath: "/var/lib/ate" }],
        },
      ],
      volumes: [
        {
          name: "capacity",
          downwardAPI: {
            items: [{ path: "name", fieldRef: { fieldPath: "metadata.name" } }],
          },
        },
        {
          name: "ate-base",
          hostPath: { path: "/var/lib/ate", type: "DirectoryOrCreate" },
        },
        {
          name: "identity",
          projected: { sources: [certificate(identity), trust(identity)] },
        },
        { name: "egress-trust", projected: { sources: [trust(serving)] } },
      ],
    },
  };
}

type Change = (pod: Json, container: Json) => unknown;

const volume =
  (source: Json): Change =>
  (pod) =>
    pod.spec.volumes.push({ name: "extra", ...source });
const hostPath = (path: string) => volume({ hostPath: { path } });
const projected = (source: Json) =>
  volume({ projected: { sources: [source] } });
const spec =
  (fields: Json): Change =>
  (pod) =>
    Object.assign(pod.spec, fields);
const has =
  (fields: Json): Change =>
  (_, container) =>
    Object.assign(container, fields);
const env =
  (valueFrom: Json): Change =>
  (_, container) =>
    container.env.push(variable("A", valueFrom));
const added =
  (change: (add: string[]) => unknown): Change =>
  (_, container) =>
    change(container.securityContext.capabilities.add);

const key = { name: "x", key: "k" };
const otherImage = `${worker.split("@")[0]}@sha256:${"a".repeat(64)}`;

const refused: [string, Change][] = [
  ["another image", has({ image: otherImage })],
  ["an image with no digest", has({ image: "alpine:3" })],
  ["one more capability", added((add) => add.push("SYS_MODULE"))],
  ["one capability less", added((add) => add.pop())],
  [
    "capabilities that drop nothing",
    (_, c) => delete c.securityContext.capabilities.drop,
  ],
  ["a privileged container", has({ securityContext: { privileged: true } })],
  ["the host network", spec({ hostNetwork: true })],
  ["the host process namespace", spec({ hostPID: true })],
  ["the host shared memory", spec({ hostIPC: true })],
  ["a host port", has({ ports: [{ containerPort: 443, hostPort: 443 }] })],
  ["a parent of the node state", hostPath("/var/lib")],
  ["the node state with a trailing slash", hostPath("/var/lib/ate/")],
  ["a parent of the network device", hostPath("/dev/net")],
  ["another host path", hostPath("/etc")],
  ["a part of a host path", (_, c) => (c.volumeMounts[0].subPath = "actors")],
  ["a Secret volume", volume({ secret: { secretName: "x" } })],
  ["a ConfigMap volume", volume({ configMap: { name: "x" } })],
  [
    "a projected ServiceAccount token",
    projected({ serviceAccountToken: { audience: "other", path: "t" } }),
  ],
  ["a projected Secret", projected({ secret: { name: "x" } })],
  ["a certificate of another signer", projected(certificate(serving))],
  ["a variable from a Secret", env({ secretKeyRef: key })],
  ["a variable from a ConfigMap", env({ configMapKeyRef: key })],
  [
    "all variables of a ConfigMap",
    has({ envFrom: [{ configMapRef: { name: "x" } }] }),
  ],
  ["another ServiceAccount", spec({ serviceAccountName: "other" })],
  ["a mounted API token", spec({ automountServiceAccountToken: true })],
  ["its own command", has({ command: ["sh"] })],
  ["a command probe", has({ livenessProbe: { exec: { command: ["sh"] } } })],
  [
    "a lifecycle hook",
    has({ lifecycle: { preStop: { httpGet: { path: "/", port: 80 } } } }),
  ],
  [
    "a second container before the worker",
    (p) => (p.spec.initContainers = [{ name: "first", image: worker }]),
  ],
];

const admitted: [string, Change][] = [
  ["that atecontroller makes", () => undefined],
  ["with the network device of the host", hostPath("/dev/net/tun")],
];

describe.skipIf(!enabled)(
  "admission of Agent Substrate on the pinned API server",
  () => {
    const cluster = `kore-substrate-admission-${randomBytes(4).toString("hex")}`;

    const kubectl = (args: string[], input?: unknown) =>
      new Promise<{ code: number; output: string }>((resolve) => {
        const child = spawn("docker", [
          "exec",
          "-i",
          cluster,
          "kubectl",
          ...args,
        ]);
        let output = "";
        child.stdout.on("data", (chunk) => (output += chunk));
        child.stderr.on("data", (chunk) => (output += chunk));
        child.on("close", (code) => resolve({ code: code ?? 1, output }));
        child.stdin.end(
          typeof input === "string" ? input : JSON.stringify(input),
        );
      });

    const dryRun = (object: Json) =>
      kubectl(["create", "--dry-run=server", "-f", "-"], object);

    const changed = (change: Change) => {
      const pod = workerPod();
      change(pod, pod.spec.containers[0]);
      return dryRun(pod);
    };

    async function eventually(what: string, check: () => Promise<boolean>) {
      for (let attempt = 0; attempt < 180; attempt++) {
        if (await check()) return;
        await sleep(1000);
      }
      const log = await run("docker", ["logs", "--tail", "40", cluster]);
      throw new Error(
        `${what} did not happen in 180 s. Correct the cause that the API server log names, then run the test again. The log ends with:\n${log.stderr}`,
      );
    }

    const mounted = (
      namespace: string,
      serviceAccountName: string,
      path: string,
    ) =>
      kubectl(["create", "--dry-run=server", "-f", "-"], {
        apiVersion: "v1",
        kind: "Pod",
        metadata: { name: "probe", namespace },
        spec: {
          serviceAccountName,
          containers: [{ name: "probe", image: "alpine:3" }],
          volumes: [{ name: "host", hostPath: { path } }],
        },
      });

    beforeAll(async () => {
      await run("docker", [
        ..."run -d --memory 1500m --privileged --name".split(" "),
        cluster,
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
      const object = (kind: string, name: string, namespace?: string) => ({
        apiVersion: "v1",
        kind,
        metadata: { name, namespace },
      });
      const made = await kubectl(["apply", "-f", "-"], {
        ...object("List", "setup"),
        items: [
          object("Namespace", "agent-sandbox-workers"),
          object("Namespace", "ate-system"),
          object("ServiceAccount", "ateworker", "agent-sandbox-workers"),
          object("ServiceAccount", "other", "agent-sandbox-workers"),
          object("ServiceAccount", "atelet", "ate-system"),
          object("ServiceAccount", "other", "ate-system"),
          object("ServiceAccount", "other", "default"),
        ],
      });
      expect(made.code, made.output).toBe(0);
      const policies = await readFile(
        join(
          await findRoot(),
          "infra/charts/platform-substrate/patches/admission.yaml",
        ),
        "utf8",
      );
      const applied = await kubectl(["apply", "-f", "-"], policies);
      expect(applied.code, applied.output).toBe(0);
      await eventually("the refusal of a bad worker pod", async () =>
        (await changed(spec({ hostNetwork: true }))).output.includes(
          "agent-substrate-worker-pod",
        ),
      );
      await eventually(
        "the refusal of the node state",
        async () => (await mounted("default", "other", "/")).code !== 0,
      );
      await sleep(5000);
    }, 600_000);

    afterAll(async () => {
      await run("docker", ["rm", "-f", "-v", cluster]);
    }, 120_000);

    test.each(admitted)("admits the worker pod %s", async (_, change) => {
      const answer = await changed(change);
      expect(answer.code, answer.output).toBe(0);
    });

    test("refuses an ephemeral container in a worker pod that runs", async () => {
      const created = await kubectl(["create", "-f", "-"], workerPod());
      expect(created.code, created.output).toBe(0);
      const path = "/api/v1/namespaces/agent-sandbox-workers/pods/pool-worker";
      const pod = JSON.parse((await kubectl(["get", "--raw", path])).output);
      pod.spec.ephemeralContainers = [{ name: "debug", image: worker }];
      const answer = await kubectl(
        [
          "replace",
          "--raw",
          `${path}/ephemeralcontainers?dryRun=All`,
          "-f",
          "-",
        ],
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
        const answer = await kubectl(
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
  },
);

test.skipIf(enabled)(
  "the admission check of Agent Substrate is opt-in: set KORE_CHECK_SUBSTRATE_ADMISSION=1 (needs docker)",
  () => undefined,
);
