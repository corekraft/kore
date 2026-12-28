import { pairEnforces } from "./network-policy-pair.js";
import type { Connection, PairObservation } from "./network-policy-pair.js";

export type Json = Record<string, unknown>;
export type Pair = "enrolled" | "unenrolled";
export type Verdict = "enforced" | "not enforced" | "mixed";

export interface Names {
  source: string;
  target: string;
}

export interface ProbeOptions {
  image: string;
  pullPolicy: string;
}

const PORT = 8080;
const HBONE_PORT = 15008;
export const SERVICE = "netpol-target";
const ROLE = "netpol-role";
const PART_OF = "app.kubernetes.io/part-of";
const ALLOWED_ACCOUNT = "netpol-allowed";
const STRANGER_ACCOUNT = "netpol-stranger";
const IDLE = "setInterval(() => {}, 60000)";
const SERVER = `require("node:http").createServer((request, response) => response.end("ok")).listen(${PORT})`;

export const PROBE_PODS = {
  server: SERVICE,
  allowed: "client-allowed",
  denied: "client-denied",
  stranger: "client-stranger",
} as const;

export function clientPods(pair: Pair): string[] {
  const shared = [PROBE_PODS.allowed, PROBE_PODS.denied];
  return pair === "enrolled" ? [...shared, PROBE_PODS.stranger] : shared;
}

export function grantOf(names: Names): string {
  return `${names.source}/${ALLOWED_ACCOUNT}`;
}

export function throwawayNames(suffix: string, pair: Pair): Names {
  return {
    source: `kore-netpol-${suffix}-${pair}-source`,
    target: `kore-netpol-${suffix}-${pair}-target`,
  };
}

export function pairNamespaces(names: Names, pair: Pair): Json[] {
  const labels =
    pair === "enrolled" ? { "istio.io/dataplane-mode": "ambient" } : undefined;
  return [names.source, names.target].map((name) => ({
    apiVersion: "v1",
    kind: "Namespace",
    metadata: labels ? { name, labels } : { name },
  }));
}

interface PodSpec {
  name: string;
  namespace: string;
  labels: Record<string, string>;
  script: string;
  ports?: Json[];
  serviceAccountName?: string | undefined;
}

function pod(spec: PodSpec, options: ProbeOptions): Json {
  return {
    apiVersion: "v1",
    kind: "Pod",
    metadata: {
      name: spec.name,
      namespace: spec.namespace,
      labels: spec.labels,
    },
    spec: {
      serviceAccountName: spec.serviceAccountName,
      securityContext: {
        runAsNonRoot: true,
        runAsUser: 1000,
        runAsGroup: 1000,
      },
      containers: [
        {
          name: "probe",
          image: options.image,
          imagePullPolicy: options.pullPolicy,
          command: ["node", "-e", spec.script],
          ports: spec.ports ?? [],
          securityContext: {
            allowPrivilegeEscalation: false,
            readOnlyRootFilesystem: true,
            capabilities: { drop: ["ALL"] },
            seccompProfile: { type: "RuntimeDefault" },
          },
        },
      ],
    },
  };
}

function serviceAccounts(namespace: string, accounts: string[]): Json[] {
  return accounts.map((name) => ({
    apiVersion: "v1",
    kind: "ServiceAccount",
    metadata: { name, namespace },
  }));
}

export function probePods(
  names: Names,
  options: ProbeOptions,
  pair: Pair,
): Json[] {
  const enrolled = pair === "enrolled";
  const docs: Json[] = [
    {
      apiVersion: "v1",
      kind: "Service",
      metadata: { name: SERVICE, namespace: names.target },
      spec: {
        selector: { app: SERVICE },
        ports: [{ port: PORT, targetPort: PORT, protocol: "TCP" }],
      },
    },
    pod(
      {
        name: PROBE_PODS.server,
        namespace: names.target,
        labels: enrolled
          ? { app: SERVICE, [PART_OF]: SERVICE }
          : { app: SERVICE },
        script: SERVER,
        ports: [{ containerPort: PORT }],
      },
      options,
    ),
    pod(
      {
        name: PROBE_PODS.allowed,
        namespace: names.source,
        labels: { [ROLE]: "client" },
        script: IDLE,
        serviceAccountName: enrolled ? ALLOWED_ACCOUNT : undefined,
      },
      options,
    ),
    pod(
      {
        name: PROBE_PODS.denied,
        namespace: names.source,
        labels: { app: PROBE_PODS.denied },
        script: IDLE,
      },
      options,
    ),
  ];
  if (!enrolled) {
    return docs;
  }
  return [
    ...serviceAccounts(names.source, [ALLOWED_ACCOUNT, STRANGER_ACCOUNT]),
    ...docs,
    pod(
      {
        name: PROBE_PODS.stranger,
        namespace: names.source,
        labels: { [ROLE]: "client" },
        script: IDLE,
        serviceAccountName: STRANGER_ACCOUNT,
      },
      options,
    ),
  ];
}

export function denyPolicy(names: Names): Json {
  return {
    apiVersion: "networking.k8s.io/v1",
    kind: "NetworkPolicy",
    metadata: { name: "default-deny", namespace: names.target },
    spec: { podSelector: {}, policyTypes: ["Ingress"] },
  };
}

export function allowPolicy(names: Names, pair: Pair): Json {
  const ports = pair === "enrolled" ? [PORT, HBONE_PORT] : [PORT];
  return {
    apiVersion: "networking.k8s.io/v1",
    kind: "NetworkPolicy",
    metadata: { name: "allow-client", namespace: names.target },
    spec: {
      podSelector: { matchLabels: { app: SERVICE } },
      policyTypes: ["Ingress"],
      ingress: [
        {
          from: [
            {
              namespaceSelector: {
                matchLabels: { "kubernetes.io/metadata.name": names.source },
              },
              podSelector: { matchLabels: { [ROLE]: "client" } },
            },
          ],
          ports: ports.map((port) => ({ protocol: "TCP", port })),
        },
      ],
    },
  };
}

export function connectCommand(target: string): string[] {
  const host = `${SERVICE}.${target}.svc.cluster.local`;
  const request = JSON.stringify(
    `GET / HTTP/1.1\r\nHost: ${host}\r\nConnection: close\r\n\r\n`,
  );
  const script = [
    `const socket = require("node:net").connect({ host: ${JSON.stringify(host)}, port: ${PORT} });`,
    `let done = false; let reply = "";`,
    `const finish = (word) => { if (!done) { done = true; console.log(word); socket.destroy(); } };`,
    `socket.setTimeout(5000, () => finish("timeout"));`,
    `socket.on("connect", () => socket.write(${request}));`,
    `socket.on("data", (chunk) => { reply += chunk; });`,
    `socket.on("error", (error) => finish(error.code));`,
    `socket.on("end", () => finish(reply.endsWith("ok") ? "connected" : "blocked"));`,
  ].join(" ");
  return ["node", "-e", script];
}

const REFUSED_WORDS = new Set([
  "blocked",
  "timeout",
  "ECONNREFUSED",
  "ECONNRESET",
]);

export function parseConnection(output: string): Connection {
  const word = output.trim();
  if (word === "connected") {
    return "connected";
  }
  return REFUSED_WORDS.has(word) ? "blocked" : "error";
}

export function verdict(observations: Record<Pair, PairObservation>): Verdict {
  const enforced = [observations.enrolled, observations.unenrolled].map(
    pairEnforces,
  );
  if (enforced.every(Boolean)) {
    return "enforced";
  }
  return enforced.some(Boolean) ? "mixed" : "not enforced";
}

export function deleteNamespaceArgs(names: string[]): string[] {
  return [
    "delete",
    "namespace",
    ...names,
    "--ignore-not-found",
    "--wait=false",
  ];
}
