import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

export const worker =
  "ghcr.io/agent-substrate/substrate/ateworker-gvisor:v1.1.0@sha256:f2743fde2cf0a479ea4e0e058c62e4a3ca6ac09b3054384c1b3ce34aced9f6ca";
const capabilities =
  "NET_ADMIN SYS_ADMIN SETUID SETGID DAC_OVERRIDE FOWNER CHOWN NET_RAW SETFCAP IPC_LOCK".split(
    " ",
  );
const identity = "podidentity.podcert.ate.dev/identity";
const serving = "servicedns.podcert.ate.dev/identity";

type Fields = Record<string, unknown>;

interface Container extends Fields {
  env: Fields[];
  securityContext: Fields & {
    capabilities: { add: string[]; drop?: string[] };
  };
  volumeMounts: { name: string; mountPath: string; subPath?: string }[];
}

export interface WorkerPod extends Fields {
  spec: Fields & {
    containers: [Container];
    volumes: Fields[];
    initContainers?: Fields[];
    ephemeralContainers?: Fields[];
  };
}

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
const variable = (name: string, valueFrom: Fields) => ({ name, valueFrom });

export function workerPod(): WorkerPod {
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

export async function ateletPod(
  namespace: string,
  serviceAccountName: string,
) {
  const release = join(
    await findRoot(),
    "infra/charts/platform-substrate/upstream/manifests/ate-install/atelet.yaml",
  );
  const daemonSet = parseAllDocuments(await readFile(release, "utf8"))
    .map((document) => document.toJS())
    .find((manifest) => manifest?.kind === "DaemonSet");
  return {
    apiVersion: "v1",
    kind: "Pod",
    metadata: { name: "atelet", namespace },
    spec: { ...daemonSet.spec.template.spec, serviceAccountName },
  };
}

export type Change = (pod: WorkerPod, container: Container) => unknown;

const volume =
  (source: Fields): Change =>
  (pod) =>
    pod.spec.volumes.push({ name: "extra", ...source });
export const hostPath = (path: string) => volume({ hostPath: { path } });
const projected = (source: Fields) =>
  volume({ projected: { sources: [source] } });
export const spec =
  (fields: Fields): Change =>
  (pod) =>
    Object.assign(pod.spec, fields);
const has =
  (fields: Fields): Change =>
  (_, container) =>
    Object.assign(container, fields);
const env =
  (valueFrom: Fields): Change =>
  (_, container) =>
    container.env.push(variable("A", valueFrom));
const added =
  (change: (add: string[]) => unknown): Change =>
  (_, container) =>
    change(container.securityContext.capabilities.add);

const withoutNodeState: Change = (pod, container) => {
  pod.spec.volumes = pod.spec.volumes.filter((v) => v["name"] !== "ate-base");
  container.volumeMounts = container.volumeMounts.filter(
    (m) => m.name !== "ate-base",
  );
};
const anotherAccountWithoutNodeState: Change = (pod, container) => {
  withoutNodeState(pod, container);
  spec({ serviceAccountName: "other" })(pod, container);
};

const key = { name: "x", key: "k" };
const otherImage = `${worker.split("@")[0]}@sha256:${"a".repeat(64)}`;

export const refused: [string, Change][] = [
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
  ["a part of a host path", (_, c) => (c.volumeMounts[0]!.subPath = "actors")],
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
  ["another ServiceAccount", anotherAccountWithoutNodeState],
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

export const admittedPods: [string, Change][] = [
  ["that atecontroller makes", () => undefined],
  ["with the network device of the host", hostPath("/dev/net/tun")],
  ["without the node state volume", withoutNodeState],
];
