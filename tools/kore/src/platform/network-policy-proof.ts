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

const PAIRS: Pair[] = ["enrolled", "unenrolled"];
const PORT = 8080;
const SERVICE = "netpol-target";
export const PROBE_PODS = {
  server: SERVICE,
  allowed: "client-allowed",
  denied: "client-denied",
} as const;
const MESH_LABEL = "istio.io/dataplane-mode";
const ROLE_LABEL = "netpol-role";
const CLIENT_PROBE_TIMEOUT_MS = 5000;

const SECURITY_CONTEXT = {
  allowPrivilegeEscalation: false,
  readOnlyRootFilesystem: true,
  runAsNonRoot: true,
  capabilities: { drop: ["ALL"] },
  seccompProfile: { type: "RuntimeDefault" },
};

const SERVER_SCRIPT = `require("node:http").createServer((request, response) => response.end("ok")).listen(${PORT})`;
const IDLE_SCRIPT = "setInterval(() => {}, 60000)";

export function throwawayNames(suffix: string, pair: Pair): Names {
  return {
    source: `kore-netpol-${suffix}-${pair}-source`,
    target: `kore-netpol-${suffix}-${pair}-target`,
  };
}

function namespace(name: string, pair: Pair): Json {
  return {
    apiVersion: "v1",
    kind: "Namespace",
    metadata: {
      name,
      ...(pair === "enrolled" ? { labels: { [MESH_LABEL]: "ambient" } } : {}),
    },
  };
}

export function pairNamespaces(names: Names, pair: Pair): Json[] {
  return [namespace(names.source, pair), namespace(names.target, pair)];
}

interface PodSpec {
  name: string;
  namespace: string;
  labels: Record<string, string>;
  command: string[];
  ports?: Json[];
}

function pod(spec: PodSpec, options: ProbeOptions): Json {
  const { name, namespace: namespaceName, labels, command, ports = [] } = spec;
  return {
    apiVersion: "v1",
    kind: "Pod",
    metadata: { name, namespace: namespaceName, labels },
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
          command,
          ports,
          securityContext: SECURITY_CONTEXT,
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
        ports: [
          { name: "http", port: PORT, targetPort: PORT, protocol: "TCP" },
        ],
      },
    },
    pod(
      {
        name: PROBE_PODS.server,
        namespace: names.target,
        labels: { app: SERVICE },
        command: ["node", "-e", SERVER_SCRIPT],
        ports: [{ containerPort: PORT }],
      },
      options,
    ),
    pod(
      {
        name: PROBE_PODS.allowed,
        namespace: names.source,
        labels: { [ROLE_LABEL]: "client" },
        command: ["node", "-e", IDLE_SCRIPT],
      },
      options,
    ),
    pod(
      {
        name: PROBE_PODS.denied,
        namespace: names.source,
        labels: { app: "client-denied" },
        command: ["node", "-e", IDLE_SCRIPT],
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
              podSelector: { matchLabels: { [ROLE_LABEL]: "client" } },
            },
          ],
          ports: [{ protocol: "TCP", port: PORT }],
        },
      ],
    },
  };
}

export function connectCommand(target: string): string[] {
  const host = `${SERVICE}.${target}.svc.cluster.local`;
  const script = `const socket = require("node:net").connect({ host: ${JSON.stringify(host)}, port: ${PORT} }); socket.setTimeout(${CLIENT_PROBE_TIMEOUT_MS}, () => { console.log("timeout"); socket.destroy(); }); socket.on("connect", () => { console.log("connected"); socket.destroy(); }); socket.on("error", (error) => console.log(error.code));`;
  return ["node", "-e", script];
}

export function parseConnection(output: string): Connection {
  const word = output.trim();
  if (word === "connected") {
    return "connected";
  }
  if (word === "timeout" || word === "ECONNREFUSED") {
    return "blocked";
  }
  return "error";
}

export function pairEnforces(observation: PairObservation): boolean {
  return (
    observation.denied === "blocked" && observation.allowed === "connected"
  );
}

export function verdict(observations: Record<Pair, PairObservation>): Verdict {
  const enforced = PAIRS.map((pair) => pairEnforces(observations[pair]));
  if (enforced.every(Boolean)) {
    return "enforced";
  }
  if (enforced.every((value) => !value)) {
    return "not enforced";
  }
  return "mixed";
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
