import type { Json } from "./gateway-proof.js";

export type Pair = "enrolled" | "unenrolled";
export type Connection = "connected" | "blocked" | "error";
export type Verdict = "enforced" | "not enforced" | "mixed";

export interface Names {
  source: string;
  target: string;
}

export interface PairObservation {
  baseline: Connection;
  denied: Connection;
  allowed: Connection;
}

export interface ProbeOptions {
  image: string;
  pullPolicy: string;
}

const PORT = 8080;
const SERVICE = "netpol-target";
const ROLE = "netpol-role";
const IDLE = "setInterval(() => {}, 60000)";
const SERVER = `require("node:http").createServer((request, response) => response.end("ok")).listen(${PORT})`;

export const PROBE_PODS = {
  server: SERVICE,
  allowed: "client-allowed",
  denied: "client-denied",
} as const;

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

export function probePods(names: Names, options: ProbeOptions): Json[] {
  return [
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
        labels: { app: SERVICE },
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
}

export function denyPolicy(names: Names): Json {
  return {
    apiVersion: "networking.k8s.io/v1",
    kind: "NetworkPolicy",
    metadata: { name: "default-deny", namespace: names.target },
    spec: { podSelector: {}, policyTypes: ["Ingress"] },
  };
}

export function allowPolicy(names: Names): Json {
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
          ports: [{ protocol: "TCP", port: PORT }],
        },
      ],
    },
  };
}

export function connectCommand(target: string): string[] {
  const host = JSON.stringify(`${SERVICE}.${target}.svc.cluster.local`);
  const script = `const socket = require("node:net").connect({ host: ${host}, port: ${PORT} }); socket.setTimeout(5000, () => { console.log("timeout"); socket.destroy(); }); socket.on("connect", () => { console.log("connected"); socket.destroy(); }); socket.on("error", (error) => console.log(error.code));`;
  return ["node", "-e", script];
}

export function parseConnection(output: string): Connection {
  const word = output.trim();
  if (word === "connected") {
    return "connected";
  }
  return word === "timeout" || word === "ECONNREFUSED" ? "blocked" : "error";
}

export function pairEnforces(observation: PairObservation): boolean {
  return (
    observation.baseline === "connected" &&
    observation.denied === "blocked" &&
    observation.allowed === "connected"
  );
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
